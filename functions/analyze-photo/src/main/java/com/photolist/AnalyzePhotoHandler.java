package com.photolist;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyRequestEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyResponseEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.photolist.model.AnalyzeRequest;
import com.photolist.model.AnalyzeResponse;
import com.photolist.service.ImageNotFoundException;
import com.photolist.service.MercadoLibreService;
import com.photolist.service.ServiceException;
import com.photolist.service.VisionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Map;
import java.util.function.Function;

public class AnalyzePhotoHandler implements
        RequestHandler<APIGatewayProxyRequestEvent, APIGatewayProxyResponseEvent> {

    private static final Logger log = LoggerFactory.getLogger(AnalyzePhotoHandler.class);
    private static final int CACHE_TTL_DAYS = 7;
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final String tableName;
    private final Function<String, VisionService.IdentifyResult> identifier;
    private final MercadoLibreService mlService;
    private final DynamoDbClient dynamoDb;

    /** Used by the Lambda runtime. */
    public AnalyzePhotoHandler() {
        this(System.getenv("TABLE_NAME"), new VisionService()::identify,
                new MercadoLibreService(), DynamoDbClient.create());
    }

    /** Used by tests to replace the external services. */
    AnalyzePhotoHandler(String tableName, Function<String, VisionService.IdentifyResult> identifier,
                        MercadoLibreService mlService, DynamoDbClient dynamoDb) {
        this.tableName = tableName;
        this.identifier = identifier;
        this.mlService = mlService;
        this.dynamoDb = dynamoDb;
    }

    @Override
    public APIGatewayProxyResponseEvent handleRequest(APIGatewayProxyRequestEvent event, Context context) {
        String requestId = context != null ? context.getAwsRequestId() : "local";
        try {
            AnalyzeRequest request = parseRequest(event);
            if (request.getImageKey() == null || request.getImageKey().isBlank()) {
                log.warn("requestId={} status=400 reason=\"imageKey is required\"", requestId);
                return jsonResponse(400, Map.of("error", "imageKey is required"));
            }

            String imageKey = request.getImageKey().trim();
            // Validated before the vision call, so a bad site never costs LLM tokens.
            String site = mlService.resolveSite(request.getSite());
            String imageHash = sha256Hex(imageKey);

            AnalyzeResponse cached = loadFromCache(imageHash, site);
            if (cached != null) {
                log.info("requestId={} status=200 cache=hit imageKey={} site={}", requestId, imageKey, site);
                cached.setCachedAt(cached.getAnalyzedAt());
                return jsonResponse(200, cached);
            }

            VisionService.IdentifyResult identified = identifier.apply(imageKey);
            if (identified == null) {
                log.info("requestId={} status=422 imageKey={} reason=\"below confidence threshold\"",
                        requestId, imageKey);
                return jsonResponse(422, Map.of("error", "Item could not be identified"));
            }

            AnalyzeResponse.MarketInfo market = mlService.buildSearchLink(identified.getSearchQuery(), site);

            String analyzedAt = Instant.now().toString();
            AnalyzeResponse response = new AnalyzeResponse();
            response.setItem(identified.getItem());
            response.setMarket(market);
            response.setAnalyzedAt(analyzedAt);
            response.setCachedAt(null);

            saveToCache(imageHash, response, identified.getSearchQuery());

            log.info("requestId={} status=200 cache=miss imageKey={} site={}",
                    requestId, imageKey, market.getSite());
            return jsonResponse(200, response);
        } catch (ImageNotFoundException e) {
            log.warn("requestId={} status=404 reason=\"{}\"", requestId, e.getMessage());
            return jsonResponse(404, Map.of("error", e.getMessage()));
        } catch (ServiceException e) {
            log.error("requestId={} status=502 upstream error: {}", requestId, e.getMessage(), e);
            return jsonResponse(502, Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            log.warn("requestId={} status=400 reason=\"{}\"", requestId, e.getMessage());
            return jsonResponse(400, Map.of("error", e.getMessage()));
        } catch (Exception e) {
            log.error("requestId={} status=500 unexpected error [{}]: {}",
                    requestId, e.getClass().getName(), e.getMessage(), e);
            return jsonResponse(500, Map.of("error", "Internal server error"));
        }
    }

    private AnalyzeRequest parseRequest(APIGatewayProxyRequestEvent event) {
        String body = event.getBody();
        if (body == null || body.isBlank()) {
            throw new IllegalArgumentException("Request body is required");
        }
        try {
            return MAPPER.readValue(body, AnalyzeRequest.class);
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid JSON body");
        }
    }

    /**
     * The cache holds what the vision model found, which does not depend on the site. The market link
     * does, so it is rebuilt for the requested site on every hit.
     */
    private AnalyzeResponse loadFromCache(String imageHash, String site) {
        if (tableName == null || tableName.isBlank()) {
            throw new IllegalStateException("TABLE_NAME environment variable is not set");
        }

        var item = dynamoDb.getItem(GetItemRequest.builder()
                        .tableName(tableName)
                        .key(Map.of("imageHash", AttributeValue.builder().s(imageHash).build()))
                        .build())
                .item();

        if (item == null || item.isEmpty()) {
            return null;
        }

        AttributeValue ttlAttr = item.get("ttl");
        AttributeValue resultAttr = item.get("resultJson");
        if (ttlAttr == null || resultAttr == null || resultAttr.s() == null) {
            return null;
        }

        long ttlEpoch = Long.parseLong(ttlAttr.n());
        if (ttlEpoch <= Instant.now().getEpochSecond()) {
            return null;
        }

        AnalyzeResponse cached;
        try {
            cached = MAPPER.readValue(resultAttr.s(), AnalyzeResponse.class);
        } catch (Exception e) {
            throw new RuntimeException("Failed to deserialize cached result", e);
        }

        // Entries written before searchQuery was stored fall back to the item name.
        AttributeValue queryAttr = item.get("searchQuery");
        String searchQuery = queryAttr != null ? queryAttr.s() : cached.getItem().getName();
        if (searchQuery == null) {
            return null;
        }
        cached.setMarket(mlService.buildSearchLink(searchQuery, site));
        return cached;
    }

    private void saveToCache(String imageHash, AnalyzeResponse response, String searchQuery) {
        if (tableName == null || tableName.isBlank()) {
            throw new IllegalStateException("TABLE_NAME environment variable is not set");
        }

        String resultJson;
        try {
            resultJson = MAPPER.writeValueAsString(response);
        } catch (Exception e) {
            throw new RuntimeException("Failed to serialize analysis result", e);
        }

        long ttlEpoch = Instant.now().plus(CACHE_TTL_DAYS, ChronoUnit.DAYS).getEpochSecond();

        dynamoDb.putItem(PutItemRequest.builder()
                .tableName(tableName)
                .item(Map.of(
                        "imageHash", AttributeValue.builder().s(imageHash).build(),
                        "ttl", AttributeValue.builder().n(String.valueOf(ttlEpoch)).build(),
                        "resultJson", AttributeValue.builder().s(resultJson).build(),
                        "searchQuery", AttributeValue.builder().s(searchQuery).build()))
                .build());
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    private APIGatewayProxyResponseEvent jsonResponse(int statusCode, Object body) {
        try {
            return new APIGatewayProxyResponseEvent()
                    .withStatusCode(statusCode)
                    .withHeaders(Map.of(
                            "Content-Type", "application/json",
                            "Access-Control-Allow-Origin", "*"))
                    .withBody(MAPPER.writeValueAsString(body));
        } catch (Exception e) {
            throw new RuntimeException("Failed to serialize response", e);
        }
    }
}
