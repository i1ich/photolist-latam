package com.photolist;

import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyRequestEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayProxyResponseEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Presigning is a local computation, so these tests need no network and no real credentials. */
class GenerateUploadUrlHandlerTest {

    private static final S3Presigner PRESIGNER = S3Presigner.builder()
            .region(Region.SA_EAST_1)
            .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("test", "test")))
            .build();

    @ParameterizedTest
    @CsvSource({"image/jpeg,.jpg", "image/png,.png", "image/webp,.webp", "IMAGE/PNG,.png"})
    void returnsAPresignedPutForSupportedTypes(String contentType, String extension) throws Exception {
        APIGatewayProxyResponseEvent response = call("bucket", "{\"contentType\":\"" + contentType + "\"}");

        assertEquals(200, response.getStatusCode());
        JsonNode body = new ObjectMapper().readTree(response.getBody());
        String key = body.get("imageKey").asText();
        assertTrue(key.matches("uploads/[0-9a-f-]{36}\\" + extension), key);
        assertTrue(body.get("uploadUrl").asText().contains(key));
        // S3 must reject a PUT whose Content-Type differs from the requested one.
        assertTrue(body.get("uploadUrl").asText().contains("X-Amz-SignedHeaders=content-type"));
        assertEquals(300, body.get("expiresIn").asInt());
    }

    @Test
    void defaultsToJpegWithoutABody() {
        assertTrue(call("bucket", null).getBody().contains(".jpg"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"contentType\":\"image/heic\"}", "{\"contentType\":\"text/html\"}", "{oops"})
    void rejectsUnsupportedInput(String body) {
        assertEquals(400, call("bucket", body).getStatusCode());
    }

    @Test
    void missingBucketConfigurationIsAServerError() {
        assertEquals(500, call(null, "{}").getStatusCode());
    }

    private static APIGatewayProxyResponseEvent call(String bucket, String body) {
        return new GenerateUploadUrlHandler(bucket, PRESIGNER)
                .handleRequest(new APIGatewayProxyRequestEvent().withBody(body), null);
    }
}
