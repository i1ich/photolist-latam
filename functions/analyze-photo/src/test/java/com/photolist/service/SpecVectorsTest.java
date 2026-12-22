package com.photolist.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.photolist.model.AnalyzeResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Random;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Runs the language-neutral vectors in {@code spec/vectors} (see {@code spec/README.md}). */
class SpecVectorsTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Path VECTORS = Path.of("../../spec/vectors");

    private final MercadoLibreService service = new MercadoLibreService();

    static Stream<JsonNode> searchLink() throws IOException {
        return vectors("search_link.jsonl");
    }

    static Stream<JsonNode> identify() throws IOException {
        return vectors("identify.jsonl");
    }

    private static Stream<JsonNode> vectors(String file) throws IOException {
        var cases = Files.readAllLines(VECTORS.resolve(file)).stream().filter(l -> !l.isBlank()).toList();
        assertTrue(!cases.isEmpty(), "no vectors in " + file);
        return cases.stream().map(SpecVectorsTest::read);
    }

    private static JsonNode read(String line) {
        try {
            return MAPPER.readTree(line);
        } catch (IOException e) {
            throw new IllegalArgumentException("Bad vector: " + line, e);
        }
    }

    @ParameterizedTest
    @MethodSource("searchLink")
    void searchLink(JsonNode c) {
        String query = c.at("/in/query").asText();
        String site = c.at("/in/site").isNull() ? null : c.at("/in/site").asText();
        if (c.at("/out").has("err")) {
            assertEquals("UnsupportedSite", c.at("/out/err").asText());
            assertThrows(IllegalArgumentException.class, () -> service.buildSearchLink(query, site));
            return;
        }
        AnalyzeResponse.MarketInfo market = service.buildSearchLink(query, site);
        assertEquals(c.at("/out/ok/site").asText(), market.getSite());
        assertEquals(c.at("/out/ok/url").asText(), market.getSearchUrl());
        // Clients read these without a null check.
        assertEquals("", market.getCurrency());
        assertTrue(market.getTopListings().isEmpty());
    }

    @ParameterizedTest
    @MethodSource("identify")
    void identify(JsonNode c) {
        String content = c.at("/in/content").asText();
        String err = c.at("/out/err").asText();
        if (err.equals("InvalidModelOutput")) {
            assertThrows(ServiceException.class, () -> VisionService.parseIdentifyResult(content));
            return;
        }
        VisionService.IdentifyResult result = VisionService.parseIdentifyResult(content);
        if (err.equals("Unidentified")) {
            assertNull(result);
            return;
        }
        JsonNode ok = c.at("/out/ok");
        assertEquals(textOrNull(ok, "name"), result.getItem().getName());
        assertEquals(textOrNull(ok, "brand"), result.getItem().getBrand());
        assertEquals(textOrNull(ok, "category"), result.getItem().getCategory());
        assertEquals(ok.get("confidence").asDouble(), result.getItem().getConfidence());
        assertEquals(textOrNull(ok, "searchQuery"), result.getSearchQuery());
    }

    /** The slug invariants from spec/README.md, on generated input. The seed is fixed, so failures repeat. */
    @Test
    void slugInvariants() {
        Random random = new Random(20261222);
        for (int i = 0; i < 50_000; i++) {
            String query = randomQuery(random);
            String slug = MercadoLibreService.slug(query);
            String shown = query.codePoints().mapToObj(Integer::toHexString).toList().toString();
            assertTrue(slug.matches("([\\p{L}\\p{N}]+(-[\\p{L}\\p{N}]+)*)?"), () -> "shape: " + shown + " -> " + slug);
            assertEquals(slug, MercadoLibreService.slug(slug), () -> "not idempotent: " + shown);
            URI.create("https://listado.mercadolibre.com.uy/" + slug);
        }
    }

    private static String randomQuery(Random random) {
        String common = "abzABZ019 -_/\"'.,\t\náéñüÇãİ\u0301\u0303";
        StringBuilder sb = new StringBuilder();
        for (int n = random.nextInt(12); n > 0; n--) {
            if (random.nextInt(4) > 0) {
                sb.append(common.charAt(random.nextInt(common.length())));
            } else {
                int cp = random.nextInt(0x1FFFF);
                if (cp < 0xD800 || cp > 0xDFFF) sb.appendCodePoint(cp);
            }
        }
        return sb.toString();
    }

    private static String textOrNull(JsonNode node, String field) {
        return node.get(field).isNull() ? null : node.get(field).asText();
    }
}
