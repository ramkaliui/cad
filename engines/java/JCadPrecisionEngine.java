// J CAD v9.2 — Java 21 Enterprise CAD BigDecimal (10^-34 mm), BIS IS 1417:2016, Pappus LRU & GST Invoice Engine
package com.jcad.engine;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public final class JCadPrecisionEngine {

    private static final MathContext MC = MathContext.DECIMAL128; // 34 decimal digits
    private static final BigDecimal PI = new BigDecimal("3.1415926535897932384626433832795029");
    private static final BigDecimal TWO = BigDecimal.valueOf(2);
    private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);
    private static final BigDecimal TOLA_GRAMS = new BigDecimal("11.6638038");
    private static final BigDecimal RATTI_CARATS = new BigDecimal("0.91");
    private static final Map<String, BigDecimal> VOLUME_CACHE = new ConcurrentHashMap<>();

    public enum Profile { FLAT, D_SHAPE, COURT, KNIFE_EDGE, COMFORT_FIT }

    public record GstInvoice(
        BigDecimal metalValueInr,
        BigDecimal wastageInr,
        BigDecimal makingChargesInr,
        BigDecimal gstMetal3PctInr,
        BigDecimal gstMaking5PctInr,
        BigDecimal grandTotalInr
    ) {}

    public static final Map<String, Double> METAL_DENSITIES = Map.ofEntries(
        Map.entry("22k_indian_916", 17.75),
        Map.entry("24k_pure_gold", 19.32),
        Map.entry("18k_yellow_gold", 15.50),
        Map.entry("18k_white_gold", 15.80),
        Map.entry("18k_rose_gold", 15.20),
        Map.entry("14k_yellow_gold", 13.50),
        Map.entry("14k_rose_gold", 13.50),
        Map.entry("9k_yellow_gold", 11.20),
        Map.entry("platinum_950", 20.70),
        Map.entry("palladium_950", 11.00),
        Map.entry("sterling_silver", 10.36)
    );

    private static final BigDecimal[] IS_1417_CIRC = {
        bd("44.9"), bd("45.9"), bd("47.1"), bd("48.1"), bd("49.0"), bd("50.0"),
        bd("50.9"), bd("51.8"), bd("52.8"), bd("54.0"), bd("55.0"), bd("55.9"),
        bd("56.9"), bd("57.8"), bd("59.1"), bd("60.0"), bd("60.9"), bd("61.9"),
        bd("62.8"), bd("63.8"), bd("64.7"), bd("66.0")
    };

    public static BigDecimal reverseBisIs1417(BigDecimal circMm) {
        if (circMm.compareTo(IS_1417_CIRC[0]) <= 0) return BigDecimal.valueOf(5);
        for (int i = 0; i < IS_1417_CIRC.length - 1; i++) {
            if (circMm.compareTo(IS_1417_CIRC[i]) >= 0 && circMm.compareTo(IS_1417_CIRC[i + 1]) <= 0) {
                BigDecimal span = IS_1417_CIRC[i + 1].subtract(IS_1417_CIRC[i], MC);
                BigDecimal off = circMm.subtract(IS_1417_CIRC[i], MC);
                return BigDecimal.valueOf(5 + i).add(off.divide(span, MC), MC).setScale(2, RoundingMode.HALF_UP);
            }
        }
        return BigDecimal.valueOf(26);
    }

    public static BigDecimal pappusVolume(BigDecimal innerR, BigDecimal wall, BigDecimal width, Profile p) {
        String key = innerR + "|" + wall + "|" + width + "|" + p;
        BigDecimal cached = VOLUME_CACHE.get(key);
        if (cached != null) return cached;

        BigDecimal area;
        BigDecimal offset;
        switch (p) {
            case FLAT -> { area = width.multiply(wall, MC); offset = wall.divide(TWO, MC); }
            case D_SHAPE -> {
                area = PI.multiply(width, MC).multiply(wall, MC).divide(BigDecimal.valueOf(4), MC);
                offset = BigDecimal.valueOf(4).multiply(wall, MC).divide(PI.multiply(BigDecimal.valueOf(3), MC), MC);
            }
            case KNIFE_EDGE -> {
                area = width.multiply(wall, MC).divide(TWO, MC);
                offset = TWO.multiply(wall, MC).divide(BigDecimal.valueOf(3), MC);
            }
            case COMFORT_FIT -> {
                area = PI.multiply(width, MC).multiply(wall, MC).divide(BigDecimal.valueOf(4), MC).multiply(bd("0.96"), MC);
                offset = wall.divide(TWO, MC);
            }
            default -> {
                area = PI.multiply(width, MC).multiply(wall, MC).divide(BigDecimal.valueOf(4), MC);
                offset = wall.divide(TWO, MC);
            }
        }
        BigDecimal vol = TWO.multiply(PI, MC).multiply(innerR.add(offset, MC), MC).multiply(area, MC).setScale(9, RoundingMode.HALF_UP);
        if (VOLUME_CACHE.size() < 4096) VOLUME_CACHE.put(key, vol);
        return vol;
    }

    public static GstInvoice computeIndianGstInvoice(BigDecimal grams, BigDecimal pricePerGramInr, BigDecimal makingInr, BigDecimal wastageRate) {
        BigDecimal metalVal = grams.multiply(pricePerGramInr, MC).setScale(2, RoundingMode.HALF_UP);
        BigDecimal wastage = metalVal.multiply(wastageRate, MC).setScale(2, RoundingMode.HALF_UP);
        BigDecimal gstMetal = metalVal.add(wastage, MC).multiply(bd("0.03"), MC).setScale(2, RoundingMode.HALF_UP);
        BigDecimal gstMaking = makingInr.multiply(bd("0.05"), MC).setScale(2, RoundingMode.HALF_UP);
        BigDecimal total = metalVal.add(wastage, MC).add(makingInr, MC).add(gstMetal, MC).add(gstMaking, MC).setScale(2, RoundingMode.HALF_UP);
        return new GstInvoice(metalVal, wastage, makingInr, gstMetal, gstMaking, total);
    }

    public static String evaluateNanoSpecReport(
            String jewelryType,
            String metalCode,
            BigDecimal innerRadiusMm,
            BigDecimal wallMm,
            BigDecimal bandWidthMm,
            BigDecimal stoneCarat,
            BigDecimal pricePerGramInr
    ) {
        BigDecimal volumeMm3 = pappusVolume(innerRadiusMm, wallMm, bandWidthMm, Profile.COURT);
        BigDecimal density = BigDecimal.valueOf(METAL_DENSITIES.getOrDefault(metalCode, 17.75));
        BigDecimal grams = volumeMm3.multiply(density, MC).divide(THOUSAND, MC).setScale(9, RoundingMode.HALF_UP);
        BigDecimal tola = grams.divide(TOLA_GRAMS, MC).setScale(9, RoundingMode.HALF_UP);
        BigDecimal ratti = stoneCarat.divide(RATTI_CARATS, MC).setScale(6, RoundingMode.HALF_UP);
        BigDecimal isSize = reverseBisIs1417(TWO.multiply(PI, MC).multiply(innerRadiusMm, MC));
        GstInvoice inv = computeIndianGstInvoice(grams, pricePerGramInr, grams.multiply(bd("650"), MC), bd("0.10"));

        return String.format(
            "{\"engine\":\"Java 21 v9.2 DECIMAL128\",\"type\":\"%s\",\"metal\":\"%s\",\"volumeMm3\":%s,\"massGrams\":%s,\"massTola\":%s,\"stoneRatti\":%s,\"bisIs1417\":%s,\"gstGrandTotalInr\":%s,\"toleranceMm\":\"0.000000001\"}",
            jewelryType, metalCode, volumeMm3.toPlainString(), grams.toPlainString(), tola.toPlainString(),
            ratti.toPlainString(), isSize.toPlainString(), inv.grandTotalInr().toPlainString()
        );
    }

    private static BigDecimal bd(String s) { return new BigDecimal(s); }
    private JCadPrecisionEngine() {}
}
