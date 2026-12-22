package com.photolist;

import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyRequestEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyResponseEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.photolist.model.AnalyzeResponse;
import com.photolist.service.ImageNotFoundException;
import com.photolist.service.MercadoLibreService;
import com.photolist.service.ServiceException;
import com.photolist.service.VisionService.IdentifyResult;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemResponse;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;
import software.amazon.awssdk.services.dynamodb.model.PutItemResponse;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AnalyzePhotoHandlerTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final FakeDynamo dynamo = new FakeDynamo();
    private int visionCalls;

    @Test
    void siteDefaultsToTheConfiguredOneWhenTheClientOmitsIt() throws Exception {
        JsonNode body = ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\"}"));

        assertEquals("MLU", body.at("/market/site").asText());
        assertEquals("https://listado.mercadolibre.com.uy/iphone-13", body.at("/market/searchUrl").asText());
        assertEquals("Apple iPhone 13", body.at("/item/name").asText());
        assertTrue(body.get("cachedAt").isNull());
        Instant.parse(body.get("analyzedAt").asText());
    }

    @Test
    void cacheHitUsesTheRequestedSiteWithoutCallingVisionAgain() throws Exception {
        JsonNode first = ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\",\"site\":\"MLA\"}"));
        JsonNode second = ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\",\"site\":\"MLM\"}"));

        assertEquals("https://listado.mercadolibre.com.mx/iphone-13", second.at("/market/searchUrl").asText());
        assertEquals(first.get("item"), second.get("item"));
        assertEquals(first.get("analyzedAt"), second.get("cachedAt"));
        assertEquals(1, visionCalls);
    }

    @Test
    void cacheEntriesWithoutSearchQueryFallBackToTheItemName() throws Exception {
        ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\"}"));
        dynamo.items.replaceAll((key, item) -> {
            Map<String, AttributeValue> legacy = new HashMap<>(item);
            legacy.remove("searchQuery");
            return legacy;
        });

        JsonNode body = ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\"}"));

        assertEquals("https://listado.mercadolibre.com.uy/apple-iphone-13", body.at("/market/searchUrl").asText());
        assertEquals(1, visionCalls);
    }

    @Test
    void expiredCacheEntryIsIgnored() throws Exception {
        ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\"}"));
        dynamo.items.replaceAll((key, item) -> {
            Map<String, AttributeValue> expired = new HashMap<>(item);
            expired.put("ttl", AttributeValue.builder().n(String.valueOf(Instant.now().getEpochSecond())).build());
            return expired;
        });

        assertTrue(ok(call(found(), "{\"imageKey\":\"uploads/a.jpg\"}")).get("cachedAt").isNull());
        assertEquals(2, visionCalls);
    }

    @Test
    void badRequestsAreRejectedBeforeTheVisionCall() {
        assertEquals(400, call(found(), null).getStatusCode());
        assertEquals(400, call(found(), "{oops").getStatusCode());
        assertEquals(400, call(found(), "{}").getStatusCode());
        assertEquals(400, call(found(), "{\"imageKey\":\" \"}").getStatusCode());
        assertEquals(400, call(found(), "{\"imageKey\":\"uploads/a.jpg\",\"site\":\"XYZ\"}").getStatusCode());
        assertEquals(0, visionCalls);
    }

    @Test
    void failuresMapToTheDocumentedStatusAndAreNotCached() {
        String body = "{\"imageKey\":\"uploads/a.jpg\"}";
        assertEquals(422, call(key -> null, body).getStatusCode());
        assertEquals(404, call(key -> { throw new ImageNotFoundException("gone"); }, body).getStatusCode());
        assertEquals(502, call(key -> { throw new ServiceException("upstream"); }, body).getStatusCode());

        APIGatewayProxyResponseEvent bug = call(key -> { throw new IllegalStateException("secret detail"); }, body);
        assertEquals(500, bug.getStatusCode());
        assertFalse(bug.getBody().contains("secret detail"));
        assertEquals("*", bug.getHeaders().get("Access-Control-Allow-Origin"));
        assertTrue(dynamo.items.isEmpty());
    }

    private Function<String, IdentifyResult> found() {
        return key -> {
            visionCalls++;
            AnalyzeResponse.ItemInfo item = new AnalyzeResponse.ItemInfo();
            item.setName("Apple iPhone 13");
            item.setConfidence(0.9);
            return new IdentifyResult(item, "iphone 13");
        };
    }

    private APIGatewayProxyResponseEvent call(Function<String, IdentifyResult> identifier, String body) {
        return new AnalyzePhotoHandler("cache", identifier, new MercadoLibreService(), dynamo)
                .handleRequest(new APIGatewayProxyRequestEvent().withBody(body), null);
    }

    private static JsonNode ok(APIGatewayProxyResponseEvent response) throws Exception {
        assertEquals(200, response.getStatusCode(), response.getBody());
        return MAPPER.readTree(response.getBody());
    }

    private static class FakeDynamo implements DynamoDbClient {
        final Map<String, Map<String, AttributeValue>> items = new HashMap<>();

        @Override
        public GetItemResponse getItem(GetItemRequest request) {
            return GetItemResponse.builder().item(items.get(request.key().get("imageHash").s())).build();
        }

        @Override
        public PutItemResponse putItem(PutItemRequest request) {
            items.put(request.item().get("imageHash").s(), request.item());
            return PutItemResponse.builder().build();
        }

        @Override
        public String serviceName() {
            return "dynamodb";
        }

        @Override
        public void close() {
        }
    }
}
