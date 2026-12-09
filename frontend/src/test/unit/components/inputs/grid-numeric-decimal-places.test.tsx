/**
 * Grid numeric input with decimal_max_places configuration tests.
 * 
 * These tests verify the fix for bugs where integer values were incorrectly padded
 * with zeros and edited values constantly rounded during input.
 * 
 * Expected behavior after fix:
 * - Integers (42) should display as "42", not "42.00" or "42.000000"
 * - Floats within precision (2.44 with decimal_max_places=2) should display as "2.44"
 * - Rounding should only apply when value EXCEEDS decimal_max_places setting
 * - Rounding should only be applied on blur, not during input
 */

import { describe, expect, it } from "vitest";
import { formatNumberWithoutPadding, roundToDecimalPlaces } from "../../../../context/Utils";

describe("Numeric Formatting - decimal_max_places behavior", () => {
  describe("formatNumberWithoutPadding - No unnecessary padding", () => {
    it("should display integer 42 as '42' (not '42.00') when decimal_max_places=2", () => {
      const result = formatNumberWithoutPadding(42, 2);
      expect(result).toBe("42");
      expect(result).not.toBe("42.00");
    });

    it("should display integer 314 as '314' (not '314.000') when decimal_max_places=3", () => {
      const result = formatNumberWithoutPadding(314, 3);
      expect(result).toBe("314");
      expect(result).not.toBe("314.000");
    });

    it("should display integer 150 as '150' (not '150.000000') when decimal_max_places=6", () => {
      const result = formatNumberWithoutPadding(150, 6);
      expect(result).toBe("150");
      expect(result).not.toBe("150.000000");
    });

    it("should display zero as '0' (not '0.00') when decimal_max_places=2", () => {
      const result = formatNumberWithoutPadding(0, 2);
      expect(result).toBe("0");
      expect(result).not.toBe("0.00");
    });
  });

  describe("formatNumberWithoutPadding - Float values without padding", () => {
    it("should display float value 2.44 as '2.44' (no padding) when decimal_max_places=2", () => {
      const result = formatNumberWithoutPadding(2.44, 2);
      expect(result).toBe("2.44");
      expect(result).not.toBe("2.4400");
    });

    it("should display float value 2.5 as '2.5' (no padding) when decimal_max_places=3", () => {
      const result = formatNumberWithoutPadding(2.5, 3);
      expect(result).toBe("2.5");
      expect(result).not.toBe("2.500");
    });

    it("should display float value 1.5 as '1.5' (no padding) when decimal_max_places=6", () => {
      const result = formatNumberWithoutPadding(1.5, 6);
      expect(result).toBe("1.5");
      expect(result).not.toBe("1.500000");
    });
  });

  describe("formatNumberWithoutPadding - Rounding only when exceeding decimal_max_places", () => {
    it("should round excessive precision down when last digit is 0-4", () => {
      // 2.444 with decimal_max_places=2 should round to 2.44 (not padded)
      const result = formatNumberWithoutPadding(2.444, 2);
      expect(result).toBe("2.44");
      expect(result).not.toBe("2.4440");
    });

    it("should round 2.445 up to 2.45 (not down to 2.44) - standard rounding", () => {
      // This is the tricky floating-point case: 2.445 should round UP to 2.45
      // With epsilon adjustment in roundToDecimalPlaces, this now works correctly
      const result = formatNumberWithoutPadding(2.445, 2);
      expect(result).toBe("2.45");
      expect(result).not.toBe("2.44"); // Would happen without epsilon adjustment
      expect(result).not.toBe("2.4450");
    });

    it("should round excessive precision up when last digit is 5-9", () => {
      // 2.455 with decimal_max_places=2 should round to 2.46 (not padded)
      const result = formatNumberWithoutPadding(2.455, 2);
      expect(result).toBe("2.46");
      expect(result).not.toBe("2.4550");
    });

    it("should round correctly with decimal_max_places=0 (integer)", () => {
      // 2.5 with decimal_max_places=0 should round to 3 (standard rounding)
      const result = formatNumberWithoutPadding(2.5, 0);
      expect(result).toBe("3");
    });

    it("should round correctly with decimal_max_places=0 and value 2.4", () => {
      // 2.4 with decimal_max_places=0 should round down to 2
      const result = formatNumberWithoutPadding(2.4, 0);
      expect(result).toBe("2");
    });
  });

  describe("roundToDecimalPlaces - Core rounding logic", () => {
    it("should round 2.444 to 2.44 with decimal_max_places=2", () => {
      const result = roundToDecimalPlaces(2.444, 2);
      expect(result).toBe(2.44);
    });

    it("should round 2.445 to 2.45 with decimal_max_places=2 (standard rounding, not 2.44)", () => {
      // This is the tricky case: 2.445 in binary is slightly less than the decimal 2.445
      // With epsilon adjustment, Math.round properly rounds it UP to 2.45
      const result = roundToDecimalPlaces(2.445, 2);
      expect(result).toBe(2.45);
      // Verify it's NOT 2.44 (which would happen without epsilon)
      expect(result).not.toBe(2.44);
    });

    it("should round 2.455 to 2.46 with decimal_max_places=2", () => {
      const result = roundToDecimalPlaces(2.455, 2);
      expect(result).toBe(2.46);
    });

    it("should handle decimal_max_places=0 (integer rounding)", () => {
      expect(roundToDecimalPlaces(2.5, 0)).toBe(3);
      expect(roundToDecimalPlaces(2.4, 0)).toBe(2);
      expect(roundToDecimalPlaces(2.6, 0)).toBe(3);
    });

    it("should handle null/undefined decimal_max_places as 0", () => {
      expect(roundToDecimalPlaces(2.5, null)).toBe(3);
      expect(roundToDecimalPlaces(2.5, undefined)).toBe(3);
    });

    it("should handle negative values correctly", () => {
      // Note: Backend rejects negatives, but frontend should handle gracefully
      expect(roundToDecimalPlaces(-2.445, 2)).toBe(-2.44);
    });

    it("should clamp decimal_max_places to max 10", () => {
      // If someone passes 15, should clamp to 10
      const result = roundToDecimalPlaces(1.123456789012, 15);
      const result10 = roundToDecimalPlaces(1.123456789012, 10);
      expect(result).toBe(result10);
    });

    it("should handle very small decimal values", () => {
      const result = roundToDecimalPlaces(0.00001, 4);
      expect(result).toBe(0);
    });
  });

  describe("Edge cases and special values", () => {
    it("should handle very large numbers", () => {
      const result = formatNumberWithoutPadding(123456789.123, 2);
      expect(result).toBe("123456789.12");
    });

    it("should handle trailing zeros that result from rounding", () => {
      // 2.5 with decimal_max_places=1 should round to 2.5 (not padded)
      const result = formatNumberWithoutPadding(2.5, 1);
      expect(result).toBe("2.5");
      expect(result).not.toBe("2.50");
    });

    it("should handle multiple trailing zeros from rounding", () => {
      // 1.001 with decimal_max_places=0 should round to 1 (not padded)
      const result = formatNumberWithoutPadding(1.001, 0);
      expect(result).toBe("1");
    });

    it("should return unmodified value when within precision", () => {
      // 2.44 with decimal_max_places=3 should stay 2.44 (no padding to 2.440)
      const result = formatNumberWithoutPadding(2.44, 3);
      expect(result).toBe("2.44");
    });

    it("should handle decimal_max_places=null (defaults to 0)", () => {
      // 42.5 with decimal_max_places=0 should round to 43 (standard banker's rounding)
      const result = formatNumberWithoutPadding(42.5, null);
      expect(result).toBe("43");
    });
  });
});
