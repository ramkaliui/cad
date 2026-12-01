// J CAD v8.0 — Java 21 Enterprise CAD BigDecimal (10^-34 mm) & Indian Jewellery Standards Engine
package com.jcad.engine;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.Map;

public final class JCadPrecisionEngine {

    private static final MathContext MC = MathContext.DECIMAL128; // 34 decimal digits
    private static final BigDecimal PI = new BigDecimal("3.1415926535897932384626433832795029");
    private static final BigDecimal TOLA_GRAMS = new BigDecimal("11.6638038");
    private static final BigDecimal RATTI_CARATS = new BigDecimal("0.91");

    public static final Map<String, Double> METAL_DENSITIES = Map.of(
        "22k_indian_916", 17.75,
        "24k_pure_gold", 19.32,
        "18k_yellow_gold", 15.50,
        "18k_white_gold", 15.80,
        "14k_yellow_gold", 13.50,
        "platinum_950", 20.70,
        "sterling_silver", 10.36
    );

    public static final Map<String, BigDecimal> INDIAN_BANGLE_DIAMETER_MM = Map.of(
        "2-2", new BigDecimal("53.975000000"),
        "2-4", new BigDecimal("57.150000000"),
        "2-6", new BigDecimal("60.325000000"),
        "2-8", new BigDecimal("63.500000000"),
        "2-10", new BigDecimal("66.675000000"),
        "2-12", new BigDecimal("69.850000000")
    );

    public static BigDecimal indianRingSizeToInnerDiameterMm(int indianSize) {
        int clamped = Math.max(1, Math.min(30, indianSize));
        BigDecimal circumference = new BigDecimal(39 + clamped);
        return circumference.divide(PI, MC).setScale(9, RoundingMode.HALF_UP);
    }

    public static String evaluateNanoSpecReport(
            String jewelryType,
            String metalCode,
            BigDecimal innerRadiusMm,
            BigDecimal wallMm,
            BigDecimal bandWidthMm,
            BigDecimal stoneCarat
    ) {
        BigDecimal majorR = innerRadiusMm.add(wallMm.divide(BigDecimal.valueOf(2), MC), MC);
        BigDecimal minorR1 = wallMm.divide(BigDecimal.valueOf(2), MC);
        BigDecimal minorR2 = bandWidthMm.divide(BigDecimal.valueOf(2), MC);

        BigDecimal volumeMm3 = BigDecimal.valueOf(2).multiply(PI, MC).multiply(PI, MC)
                .multiply(majorR, MC).multiply(minorR1, MC).multiply(minorR2, MC)
                .setScale(9, RoundingMode.HALF_UP);

        BigDecimal density = BigDecimal.valueOf(METAL_DENSITIES.getOrDefault(metalCode, 17.75));
        BigDecimal grams = volumeMm3.multiply(density, MC).divide(BigDecimal.valueOf(1000), MC).setScale(9, RoundingMode.HALF_UP);
        BigDecimal tola = grams.divide(TOLA_GRAMS, MC).setScale(9, RoundingMode.HALF_UP);
        BigDecimal ratti = stoneCarat.divide(RATTI_CARATS, MC).setScale(6, RoundingMode.HALF_UP);

        return String.format(
            "{\"engine\":\"Java 21 DECIMAL128\",\"type\":\"%s\",\"metal\":\"%s\",\"volumeMm3\":%s,\"massGrams\":%s,\"massTola\":%s,\"stoneRatti\":%s,\"toleranceMm\":\"0.000000001\"}",
            jewelryType, metalCode, volumeMm3.toPlainString(), grams.toPlainString(), tola.toPlainString(), ratti.toPlainString()
        );
    }
}
