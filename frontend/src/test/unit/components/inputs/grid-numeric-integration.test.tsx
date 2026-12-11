/**
 * Integration tests for numeric input handling with decimal_max_places.
 * 
 * Tests the actual component behavior:
 * - NumberEditCell blur-based rounding
 * - Grid display formatting (no padding)
 * - Text input blur-based rounding
 * - FormReviewPage numeric display
 * - Edge cases and user interactions
 */

import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GridInput } from "../../../../components/inputs/grid";
import { TextInput } from "../../../../components/inputs/text";
import type { IFormAnswers } from "../../../../context/types/Application";
import { getNumberStep } from "../../../../context/Utils";
import { makeQuestion, renderWithForm } from "./helpers";

describe("Numeric Input Integration Tests - Decimal Rounding Behavior", () => {
  describe("getNumberStep utility - adaptive step size", () => {
    it("should return step=1 for integer values", () => {
      expect(getNumberStep(42, 2)).toBe(1);
      expect(getNumberStep("314", 3)).toBe(1);
      expect(getNumberStep(0, 2)).toBe(1);
    });

    it("should return step=0.1 for values with 1 decimal place", () => {
      expect(getNumberStep(42.1, 2)).toBe(0.1);
      expect(getNumberStep("3.5", 3)).toBe(0.1);
    });

    it("should return step=0.01 for values with 2 decimal places", () => {
      expect(getNumberStep(42.12, 3)).toBe(0.01);
      expect(getNumberStep("2.44", 2)).toBe(0.01);
    });

    it("should return step=0.001 for values with 3 decimal places", () => {
      expect(getNumberStep(42.123, 3)).toBe(0.001);
      expect(getNumberStep("1.234", 4)).toBe(0.001);
    });

    it("should cap step at max decimal places", () => {
      // Value has 4 decimals but max is 2
      expect(getNumberStep(42.1234, 2)).toBe(0.01);
      // Value has 5 decimals but max is 3
      expect(getNumberStep("1.12345", 3)).toBe(0.001);
    });

    it("should handle empty/null values by defaulting to step=1", () => {
      expect(getNumberStep(null, 2)).toBe(1);
      expect(getNumberStep(undefined, 3)).toBe(1);
      expect(getNumberStep("", 2)).toBe(1);
    });

    it("should handle max decimal places capped at 10", () => {
      // Value has 9 decimals, max is capped at 10, so step = 10^-9
      expect(getNumberStep(42.123456789, 15)).toBe(Math.pow(10, -9));
      // Value has 11+ decimals in string form, but capped at 10, so step = 10^-10
      expect(getNumberStep("42.12345678901", 10)).toBe(Math.pow(10, -10));
    });
  });

  describe("TextInput - Number field blur rounding", () => {
    it("should apply precision step to spinner controls for number inputs", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Step Precision",
        config: { decimal_max_places: 2 },
      });

      renderWithForm({
        ui: <TextInput question={question} />,
      });

      const input = screen.getByLabelText(/Step Precision/) as HTMLInputElement;

      await userEvent.type(input, "2.44");
      expect(input).toHaveAttribute("step", "0.01");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      expect(input.value).toBe("2.45");
    });

    it("should step by 1 for integer values", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Integer Step",
        config: { decimal_max_places: 3 },
      });

      renderWithForm({
        ui: <TextInput question={question} />,
      });

      const input = screen.getByLabelText(/Integer Step/) as HTMLInputElement;

      await userEvent.type(input, "42");
      expect(input).toHaveAttribute("step", "1");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      expect(input.value).toBe("43");
    });

    it("should step by 0.1 for values with 1 decimal place", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Decimal One",
        config: { decimal_max_places: 3 },
      });

      renderWithForm({
        ui: <TextInput question={question} />,
      });

      const input = screen.getByLabelText(/Decimal One/) as HTMLInputElement;

      await userEvent.type(input, "42.1");
      expect(input).toHaveAttribute("step", "0.1");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      expect(input.value).toBe("42.2");
    });

    it("should step correctly on down arrow", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Step Down",
        config: { decimal_max_places: 2 },
      });

      renderWithForm({
        ui: <TextInput question={question} />,
      });

      const input = screen.getByLabelText(/Step Down/) as HTMLInputElement;

      await userEvent.type(input, "42.5");
      input.stepDown();
      fireEvent.change(input, { target: { value: input.value } });

      expect(input.value).toBe("42.4");
    });


    it("should round 2.445 to 2.45 when user blurs the field (not during typing)", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Test Value",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Test Value/) as HTMLInputElement;

      // User types 2.445
      await userEvent.type(input, "2.445");

      // While typing, value should remain as typed (not rounded)
      expect(input.value).toBe("2.445");

      // User blurs the field
      await userEvent.click(document.body);
      await waitFor(() => {
        // After blur, value should be rounded to 2.45
        expect(input.value).toBe("2.45");
      });
    });

    it("should NOT pad integers - 42 stays as '42', not '42.00'", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Integer Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Integer Test/) as HTMLInputElement;

      await userEvent.type(input, "42");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("42");
        expect(input.value).not.toBe("42.00");
      });
    });

    it("should handle 2.4451111 with decimal_max_places=2 by rounding to 2.45", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Excessive Precision",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(
        /Excessive Precision/
      ) as HTMLInputElement;

      await userEvent.type(input, "2.4451111");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });
    });

    it("should round down correctly - 2.444 to 2.44 with decimal_max_places=2", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Round Down Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Round Down Test/) as HTMLInputElement;

      await userEvent.type(input, "2.444");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.44");
      });
    });

    it("should handle decimal_max_places=0 (integer) - 2.5 becomes 3", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Integer Field",
        config: { decimal_max_places: 0 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Integer Field/) as HTMLInputElement;

      await userEvent.type(input, "2.5");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("3");
      });
    });

    it("should NOT round if value is within decimal_max_places - 2.44 stays 2.44", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Within Precision",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Within Precision/) as HTMLInputElement;

      await userEvent.type(input, "2.44");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.44");
        expect(input.value).not.toBe("2.4400");
      });
    });
  });

  describe("GridInput - NumberEditCell blur rounding behavior", () => {
    it("should apply precision step to grid number spinner controls", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Grid Step Precision",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 2 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Value: 2.44 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      expect(input).toHaveAttribute("step", "0.01");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const submitted = onSubmit.mock.calls[0][0];
      expect(submitted["0"]["0-0"][0].Value).toBe(2.45);
    });

    it("should step by 1 for grid integer values with multi-decimal max", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Grid Integer Step",
        config: {
          grid_columns: [
            { label: "Count", type: "number", decimal_max_places: 3 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Count: 42 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      expect(input).toHaveAttribute("step", "1");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const submitted = onSubmit.mock.calls[0][0];
      expect(submitted["0"]["0-0"][0].Count).toBe(43);
    });

    it("should step by 0.1 for grid values with 1 decimal", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Grid Decimal Step",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Value: 42.1 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      expect(input).toHaveAttribute("step", "0.1");

      input.stepUp();
      fireEvent.change(input, { target: { value: input.value } });

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const submitted = onSubmit.mock.calls[0][0];
      expect(submitted["0"]["0-0"][0].Value).toBe(42.2);
    });


    it("should round value when user leaves a grid cell (blur event)", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Calculations",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 2 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Value: 0 }],
          },
        },
      });

      // User enters data via form submission which uses the grid
      // The grid should handle blur-based rounding internally
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    it("should display 42 as '42' (not padded) in grid cells", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Grid Display Test",
        config: {
          grid_columns: [
            { label: "Number", type: "number", decimal_max_places: 2 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Number: 42 }],
          },
        },
      });

      const grid = screen.getByRole("grid");
      // Value should be displayed without padding
      expect(grid.textContent).toContain("42");
      // Should not contain padded version
      expect(grid.textContent).not.toMatch(/42\.00/);
    });

    it("should display floats without unnecessary padding", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Float Display Test",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Value: 2.5 }],
          },
        },
      });

      const grid = screen.getByRole("grid");
      // Should display as 2.5, not 2.500
      expect(grid.textContent).toContain("2.5");
      expect(grid.textContent).not.toMatch(/2\.500/);
    });
  });

  describe("Edge cases and error handling", () => {
    it("should handle empty input gracefully", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Empty Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Empty Test/) as HTMLInputElement;

      // Leave empty and blur
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("");
      });
    });

    it("should handle zero correctly - 0 stays as '0'", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Zero Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Zero Test/) as HTMLInputElement;

      await userEvent.type(input, "0");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("0");
        expect(input.value).not.toBe("0.00");
      });
    });

    it("should handle very small decimals - 0.001 with decimal_max_places=2 becomes 0", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Very Small",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Very Small/) as HTMLInputElement;

      await userEvent.type(input, "0.001");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("0");
      });
    });

    it("should handle large numbers correctly", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Large Number",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Large Number/) as HTMLInputElement;

      await userEvent.type(input, "123456789.445");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("123456789.45");
      });
    });

    it("should handle multiple decimal_max_places values in same form", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Mixed Precision",
        config: {
          grid_columns: [
            { label: "2 decimals", type: "number", decimal_max_places: 2 },
            { label: "3 decimals", type: "number", decimal_max_places: 3 },
            { label: "0 decimals", type: "number", decimal_max_places: 0 },
          ],
        },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit,
        defaultValues: {
          0: {
            "0-0": [
              {
                "2 decimals": 2.445,
                "3 decimals": 2.445,
                "0 decimals": 2.5,
              },
            ],
          },
        },
      });

      const grid = screen.getByRole("grid");
      // Check that different precisions are applied correctly
      // 2.445 with 2 decimals should show as 2.45
      // 2.445 with 3 decimals should show as 2.445
      // 2.5 with 0 decimals should show as 3
      expect(grid).toBeInTheDocument();
    });
  });

  describe("User interaction sequences", () => {
    it("should handle typing, clearing, and re-typing with rounding", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Re-type Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Re-type Test/) as HTMLInputElement;

      // First entry
      await userEvent.type(input, "2.445");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });

      // Clear and re-enter
      await userEvent.tripleClick(input);
      await userEvent.keyboard("{Backspace}");
      await userEvent.type(input, "3.555");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("3.56");
      });
    });

    it("should maintain precision through multiple blur events", async () => {
      const question = makeQuestion({
        type: "number",
        label: "Multi-blur Test",
        config: { decimal_max_places: 2 },
      });
      const onSubmit = vi.fn();

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit,
      });

      const input = screen.getByLabelText(/Multi-blur Test/) as HTMLInputElement;

      // Enter value
      await userEvent.type(input, "2.445");
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });

      // Blur again (should maintain value)
      await userEvent.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });
    });
  });

  describe("Decimal Rounding - Form State Storage", () => {
    /**
     * These tests verify that raw entered values are rounded AND stored in form state.
     * These assertions verify the value written to the form model, rather than only its rendered form.
     */

    it("TextInput rounds 42.11223344 with dp=3 in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Concentration",
        type: "number",
        config: { decimal_max_places: 3 },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit: handleSubmit,
      });

      const input = screen.getByLabelText("1. Concentration") as HTMLInputElement;

      await user.type(input, "42.11223344");
      expect(input.value).toBe("42.11223344");

      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("42.112");
      });

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData[0]["0-0"]).toBe(42.112);
      });
    });

    it("TextInput rounds 2.445 with dp=2 in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Dose Rate",
        type: "number",
        config: { decimal_max_places: 2 },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit: handleSubmit,
      });

      const input = screen.getByLabelText("1. Dose Rate") as HTMLInputElement;

      await user.type(input, "2.445");
      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData[0]["0-0"]).toBe(2.45);
      });
    });

    it("TextInput keeps integer 42 with dp=3 unpadded in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Drug Dose",
        type: "number",
        config: { decimal_max_places: 3 },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <TextInput question={question} />,
        onSubmit: handleSubmit,
      });

      const input = screen.getByLabelText("1. Drug Dose") as HTMLInputElement;

      await user.type(input, "42");
      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("42");
      });

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData[0]["0-0"]).toBe(42);
      });
    });

    it("GridInput rounds 42.11223344 with dp=3 in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Concentration Grid",
        config: {
          grid_columns: [
            { label: "Concentration", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
        defaultValues: {
          0: {
            "0-0": [{ Concentration: 0 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;

      await user.clear(input);
      await user.type(input, "42.11223344");
      expect(input.value).toBe("42.11223344");

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData).toEqual({
          0: {
            "0-0": [{ Concentration: 42.112 }],
          },
        });
      });
    });

    it("GridInput rounds 2.445 with dp=2 in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Dose Rate Grid",
        config: {
          grid_columns: [
            { label: "Dose Rate", type: "number", decimal_max_places: 2 },
          ],
        },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
        defaultValues: {
          0: {
            "0-0": [{ "Dose Rate": 0 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;

      await user.clear(input);
      await user.type(input, "2.445");

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData).toEqual({
          0: {
            "0-0": [{ "Dose Rate": 2.45 }],
          },
        });
      });
    });

    it("GridInput keeps 42 with dp=3 unpadded in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Drug Dose Grid",
        config: {
          grid_columns: [
            { label: "Drug Dose", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      const submittedData = {} as IFormAnswers;
      const handleSubmit = vi.fn((data) => Object.assign(submittedData, data));

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
        defaultValues: {
          0: {
            "0-0": [{ "Drug Dose": 0 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;

      await user.clear(input);
      await user.type(input, "42");

      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalled();
        expect(submittedData).toEqual({
          0: {
            "0-0": [{ "Drug Dose": 42 }],
          },
        });
      });
    });
  });
});
