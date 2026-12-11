import { describe, expect, it } from "vitest";

import { roundToDecimalPlaces } from "../../../../context/Utils";

describe("roundToDecimalPlaces", () => {
    it.each([
        [2.444, 2, 2.44],
        [2.445, 2, 2.45],
        [2.455, 2, 2.46],
        [42.11223344, 3, 42.112],
        [42.11249, 3, 42.112],
        [1.2449, 2, 1.24],
        [0.45, 0, 0],
        [42.5, 0, 43],
        [42.4, 0, 42],
    ])("rounds %p to %i decimal places", (value, decimalPlaces, expected) => {
        expect(roundToDecimalPlaces(value, decimalPlaces)).toBe(expected);
    });

    it("defaults missing precision to integer rounding", () => {
        expect(roundToDecimalPlaces(2.5, null)).toBe(3);
        expect(roundToDecimalPlaces(2.5, undefined)).toBe(3);
    });

    it("clamps precision to the validated range", () => {
        expect(roundToDecimalPlaces(1.123456789012, 15)).toBe(1.123456789);
    });

    it("preserves finite values when exponent shifting would overflow", () => {
        expect(roundToDecimalPlaces(1e308, 2)).toBe(1e308);
    });
});
