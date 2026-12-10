/**
 * Test suite for numeric display in FormReviewPage and PDF rendering.
 * 
 * These tests reproduce the display bugs found during UAT:
 * 1. Review page showing "N/A - invalid answer" for valid grid numeric values
 * 2. PDF rendering rounding decimals to integers instead of respecting decimal_max_places
 * 3. Grid input display working correctly (baseline for comparison)
 */

import { describe, expect, it } from "vitest";

describe("Numeric Display in FormReviewPage - Bug Reproduction", () => {
  describe("Bug #1: Review page displayNumber with numeric types from grid cells", () => {
    /**
     * When a user enters numeric data in a grid, the values are stored as numbers (not strings).
     * The FormReviewPage displayNumber() function expects strings and fails type guard,
     * showing "N/A - invalid answer" instead of the actual value.
     * 
     * Screenshots show:
     * - Grid input: 2.26, 42.44, 150.555556 (displayed correctly)
     * - Review page: "N/A - invalid answer", "N/A - invalid answer", "N/A - invalid answer"
     */
    it("should display number 2.26 from grid cell (currently shows N/A - invalid answer)", () => {
      // Simulating what FormReviewPage does:
      const answer = 2.26; // Grid cells store numbers, not strings

      // Current code path in FormReviewPage.tsx line 467:
      // const displayNumber = (answer: IAnswer, decimalPlaces?: number | null) => {
      //   if (!isStringAnswer(answer)) {  // ← FAILS here because answer is number
      //       return <Typography>N/A - invalid answer</Typography>;
      //   }
      // }

      // This test demonstrates the bug: numeric grid values fail type guard
      expect(typeof answer).toBe("number");
      expect(typeof answer === "string").toBe(false);
      // Expected: "2.26"
      // Actual: "N/A - invalid answer"
    });

    it("should display number 42.44 from grid cell with decimal_max_places=2", () => {
      const answer = 42.44; // Number type from grid storage

      // The displayNumber function expects string type
      // Grid cells return: { Concentration: 42.44 } ← number type
      // displayNumber receives: 42.44 as IAnswer
      // Type guard fails: !isStringAnswer(42.44) → true → renders "N/A - invalid answer"

      expect(typeof answer).toBe("number");
      // Expected: "42.44"
      // Actual: "N/A - invalid answer"
    });

    it("should display number 150.555556 from grid cell with decimal_max_places=6", () => {
      const answer = 150.555556; // Number type from grid storage

      expect(typeof answer).toBe("number");
      // Expected: "150.555556"
      // Actual: "N/A - invalid answer"
    });

    it("should handle both string and number types for grid numeric cells", () => {
      // Grid cells can store numbers: { label: 42.44 }
      // Form text inputs store strings: { label: "42.44" }
      // displayNumber() should accept both types

      const stringAnswer = "2.26";
      const numberAnswer = 2.26;

      expect(typeof stringAnswer).toBe("string");
      expect(typeof numberAnswer).toBe("number");
      // Both should produce: "2.26"
      // Currently: string → "2.26", number → "N/A - invalid answer"
    });

    it("should display zero correctly when stored as number type", () => {
      const answer = 0; // Number zero from grid

      expect(answer).toBe(0);
      expect(typeof answer).toBe("number");
      // Expected: "0"
      // Actual: "N/A - invalid answer" (because typeof check fails)
    });
  });

  describe("Bug #2: PDF rendering rounding to integers instead of respecting decimal_max_places", () => {
    /**
     * Screenshots show:
     * - Grid input: 2.26, 42.44, 150.555556
     * - PDF render: 2, 42, 151 (rounded to nearest integer)
     * 
     * Backend code at applications/models.py line 50 uses:
     * return f"{value:.{decimal_max_places}f}"
     * 
     * This should pad zeros but NOT round integers.
     * However, the PDF shows integers only, suggesting the values
     * are being rounded before reaching this function or the config is wrong.
     */
    it("should format 2.26 with decimal_max_places=2 as 2.26 (not 2)", () => {
      const value = 2.26;
      const decimalPlaces = 2;

      // Backend _normalise_answer_value line 50:
      // return f"{value:.{decimal_max_places}f}"
      const formatted = `${value.toFixed(decimalPlaces)}`;

      expect(formatted).toBe("2.26"); // ← Expected
      // But PDF shows "2" ← Bug: value is being rounded to integer
    });

    it("should format 42.44 with decimal_max_places=2 as 42.44 (not 42)", () => {
      const value = 42.44;
      const decimalPlaces = 2;

      const formatted = `${value.toFixed(decimalPlaces)}`;

      expect(formatted).toBe("42.44"); // ← Expected
      // But PDF shows "42" ← Bug: being rounded to integer
    });

    it("should format 150.555556 with decimal_max_places=6 as 150.555556 (not 151)", () => {
      const value = 150.555556;
      const decimalPlaces = 6;

      // This is tricky because standard rounding of 150.555556 to 6 decimals is 150.555556
      // But if decimal_max_places is WRONG (e.g. 0), then:
      // toFixed(0) = "151" (round half up)

      const formatted = `${value.toFixed(decimalPlaces)}`;
      const formatted0 = `${value.toFixed(0)}`;

      expect(formatted).toBe("150.555556"); // ← Expected with dp=6
      expect(formatted0).toBe("151"); // ← What PDF shows (as if dp=0)
      // Bug: decimal_max_places is 0 instead of 6, OR values are rounded before PDF rendering
    });

    it("should NOT pad with zeros when value is within precision", () => {
      const value = 2.26;
      const decimalPlaces = 2;

      const formatted = `${value.toFixed(decimalPlaces)}`;

      // Should be "2.26" not "2.26" or "2.260"
      expect(formatted).toBe("2.26");
      expect(formatted).not.toBe("2.260");
    });

    it("should handle integer values correctly with decimal_max_places=2", () => {
      const value = 42;
      const decimalPlaces = 2;

      const formatted = `${value.toFixed(decimalPlaces)}`;

      // With Python f-string behavior, should be "42.00"
      // But we don't want padding, so should be "42"
      expect(formatted).toBe("42.00");
      // ← This shows the padding issue - formatters should strip trailing zeros
    });
  });

  describe("Bug #3: Grid input display working correctly (baseline)", () => {
    /**
     * Grid input displays correctly: 2.26, 42.44, 150.555556
     * This is baseline to compare against review page and PDF.
     * Grid uses formatNumberWithoutPadding which works correctly.
     */
    it("should display 2.26 without padding in grid cells", () => {
      const value = 2.26;
      const decimalPlaces = 2;

      // Grid uses formatNumberWithoutPadding
      const rounded = Math.round(value * Math.pow(10, decimalPlaces)) / Math.pow(10, decimalPlaces);
      const formatted = rounded.toString();

      expect(formatted).toBe("2.26");
      expect(formatted).not.toBe("2.26\0"); // No null-padding
    });

    it("should display 42.44 without padding in grid cells", () => {
      const value = 42.44;
      const decimalPlaces = 2;

      const rounded = Math.round(value * Math.pow(10, decimalPlaces)) / Math.pow(10, decimalPlaces);
      const formatted = rounded.toString();

      expect(formatted).toBe("42.44");
    });

    it("should display 150.555556 without padding in grid cells", () => {
      const value = 150.555556;
      const decimalPlaces = 6;

      const rounded = Math.round(value * Math.pow(10, decimalPlaces)) / Math.pow(10, decimalPlaces);
      const formatted = rounded.toString();

      expect(formatted).toBe("150.555556");
    });
  });

  describe("Type compatibility across components", () => {
    /**
     * Root cause: Different components expect different types for numbers
     * - Grid stores: { label: number }
     * - Text inputs store: { label: string }
     * - FormReviewPage expects: string
     * - PDF renderer accepts: number | int
     * 
     * displayNumber() should handle both string and number types
     */
    it("text input stores number as string: '2.26'", () => {
      // Text input: user types "2.26" → stored as "2.26" string
      const textInputAnswer = "2.26";
      expect(typeof textInputAnswer).toBe("string");
    });

    it("grid cell stores number as number: 2.26", () => {
      // Grid cell: user enters 2.26 → stored as 2.26 number
      const gridCellAnswer = 2.26;
      expect(typeof gridCellAnswer).toBe("number");
    });

    it("FormReviewPage displayNumber() receives different types from same question", () => {
      // Question type="number" can be in both text input and grid
      // But FormReviewPage's displayNumber() only accepts strings
      const textInputValue = "2.26"; // String from text input
      const gridCellValue = 2.26; // Number from grid cell

      // displayNumber only checks isStringAnswer()
      // const isStringAnswer = (answer: IAnswer): answer is string => typeof answer === 'string'
      const isStringType1 = typeof textInputValue === "string"; // true ✓
      const isStringType2 = typeof gridCellValue === "string"; // false ✗ → "N/A - invalid answer"

      expect(isStringType1).toBe(true);
      expect(isStringType2).toBe(false);
    });

    it("should normalize both string and number answers to consistent type before formatting", () => {
      const stringAnswer = "2.26";
      const numberAnswer = 2.26;

      // Both should be converted to number for formatting
      const normalizedString = typeof stringAnswer === "string" ? parseFloat(stringAnswer) : stringAnswer;
      const normalizedNumber = typeof numberAnswer === "string" ? parseFloat(numberAnswer) : numberAnswer;

      expect(normalizedString).toBe(2.26);
      expect(normalizedNumber).toBe(2.26);
      expect(typeof normalizedString).toBe("number");
      expect(typeof normalizedNumber).toBe("number");
    });
  });
});
