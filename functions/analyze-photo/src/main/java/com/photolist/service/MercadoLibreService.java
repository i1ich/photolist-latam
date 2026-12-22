package com.photolist.service;

import com.photolist.model.AnalyzeResponse;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Builds a MercadoLibre deep-link URL for the identified item.
 * The /sites/{site}/search endpoint requires app certification (403 for uncertified apps),
 * so we return a search URL that the user opens directly in their browser.
 *
 * <p>The behavior of this class is specified in {@code spec/README.md} and checked by the
 * vectors in {@code spec/vectors}.
 */
public class MercadoLibreService {

    // Full search hosts: Brazil uses the Portuguese spelling ("lista", "mercadolivre").
    private static final Map<String, String> SEARCH_HOSTS = Map.of(
            "MLU", "listado.mercadolibre.com.uy",
            "MLA", "listado.mercadolibre.com.ar",
            "MLB", "lista.mercadolivre.com.br",
            "MLM", "listado.mercadolibre.com.mx",
            "MLC", "listado.mercadolibre.cl",
            "MCO", "listado.mercadolibre.com.co",
            "MLV", "listado.mercadolibre.com.ve",
            "MPE", "listado.mercadolibre.com.pe"
    );

    private final String defaultSite = System.getenv().getOrDefault("ML_SITE", "MLU");

    public AnalyzeResponse.MarketInfo buildSearchLink(String searchQuery, String site) {
        String resolvedSite = resolveSite(site);
        String searchUrl = "https://" + SEARCH_HOSTS.get(resolvedSite) + "/" + slug(searchQuery);

        AnalyzeResponse.MarketInfo market = new AnalyzeResponse.MarketInfo();
        market.setSite(resolvedSite);
        market.setCurrency("");
        market.setPriceMin(0);
        market.setPriceMax(0);
        market.setPriceMedian(0);
        market.setTopListings(Collections.emptyList());
        market.setSearchUrl(searchUrl);
        return market;
    }

    /**
     * Normalizes a site code; blank means the configured default.
     *
     * @throws IllegalArgumentException if the code is not a supported MercadoLibre site
     */
    public String resolveSite(String site) {
        if (site == null || site.isBlank()) {
            return defaultSite;
        }
        String code = site.trim().toUpperCase(Locale.ROOT);
        if (!SEARCH_HOSTS.containsKey(code)) {
            throw new IllegalArgumentException("Unsupported site. Allowed: "
                    + String.join(", ", SEARCH_HOSTS.keySet().stream().sorted().toList()));
        }
        return code;
    }

    /** Search path segment for a query: letters and digits joined by single hyphens; may be empty. */
    static String slug(String searchQuery) {
        if (searchQuery == null) return "";
        // NFC first, so a decomposed "á" keeps its accent. Marks that have no composed form are dropped:
        // treated as separators, they would split the word.
        return Normalizer.normalize(searchQuery, Normalizer.Form.NFC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("\\p{M}+", "")
                .replaceAll("[^\\p{L}\\p{N}]+", " ")
                .trim()
                .replace(' ', '-');
    }

    static double computeMedian(List<Double> prices) {
        if (prices.isEmpty()) return 0;
        List<Double> sorted = new ArrayList<>(prices);
        Collections.sort(sorted);
        int n = sorted.size();
        return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2.0;
    }
}
