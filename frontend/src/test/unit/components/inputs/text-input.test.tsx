import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TextInput } from "../../../../components/inputs/text";
import { ERROR_MSG } from "../../../../context/Constants";
import { makeQuestion, renderWithForm } from "./helpers";


describe("TextInput", () => {
  describe("Basic text input rendering", () => {
    it("renders label and description helper text", () => {
      const question = makeQuestion({ label: "Applicant name", description: "Enter your full name" });

      renderWithForm({ ui: <TextInput question={question} /> });

      expect(screen.getByLabelText("1. Applicant name")).toBeInTheDocument();
      expect(screen.getByText("Enter your full name")).toBeInTheDocument();
    });

    it("trims string values on blur", () => {
      const question = makeQuestion({ label: "Title" });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Title") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "  padded value  " } });
      fireEvent.blur(input);

      expect(input.value).toBe("padded value");
    });

    it("shows required error in Alert on submit when empty", async () => {
      const question = makeQuestion({ label: "Required field", is_required: true });

      renderWithForm({ ui: <TextInput question={question} /> });

      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent(ERROR_MSG.required);
    });
  });

  describe("Numeric input - Decimal rounding on blur", () => {
    it("shows invalid-number validation instead of required when number input has bad text", async () => {
      const question = makeQuestion({
        label: "Numeric required",
        type: "number",
        is_required: true,
        config: { decimal_max_places: 2 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText(/1\. Numeric required/) as HTMLInputElement;
      Object.defineProperty(input, "validity", {
        configurable: true,
        value: { ...input.validity, badInput: true },
      });
      fireEvent.change(input, { target: { value: "12asd" } });
      fireEvent.blur(input);
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.invalidNumber);
      expect(alert).not.toHaveTextContent(ERROR_MSG.required);
    });

    it("switches from required to invalid-number when bad numeric input is entered", async () => {
      const question = makeQuestion({
        label: "Numeric required transition",
        type: "number",
        is_required: true,
        config: { decimal_max_places: 2 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_MSG.required);

      const input = screen.getByLabelText(/1\. Numeric required transition/) as HTMLInputElement;
      Object.defineProperty(input, "validity", {
        configurable: true,
        value: { ...input.validity, badInput: true },
      });

      fireEvent.change(input, { target: { value: "12asd" } });
      fireEvent.blur(input);
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.invalidNumber);
      expect(alert).not.toHaveTextContent(ERROR_MSG.required);
    });

    it("returns to required after clearing an invalid numeric value", async () => {
      const question = makeQuestion({
        label: "Numeric required clear flow",
        type: "number",
        is_required: true,
        config: { decimal_max_places: 2 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText(/1\. Numeric required clear flow/) as HTMLInputElement;
      Object.defineProperty(input, "validity", {
        configurable: true,
        value: { ...input.validity, badInput: true },
      });

      fireEvent.change(input, { target: { value: "12asd" } });
      fireEvent.blur(input);
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_MSG.invalidNumber);

      Object.defineProperty(input, "validity", {
        configurable: true,
        value: { ...input.validity, badInput: false },
      });
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.blur(input);
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.required);
      expect(alert).not.toHaveTextContent(ERROR_MSG.invalidNumber);
    });

    it("stores the rounded numeric value in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Concentration",
        type: "number",
        config: { decimal_max_places: 3 },
      });
      const onSubmit = vi.fn();

      renderWithForm({ ui: <TextInput question={question} />, onSubmit });

      const input = screen.getByLabelText("1. Concentration") as HTMLInputElement;
      await user.type(input, "42.11223344");
      await user.click(document.body);
      await user.click(screen.getByRole("button", { name: "Submit" }));

      expect(onSubmit).toHaveBeenCalledWith({
        0: {
          "0-0": 42.112,
        },
      });
    });

    it("should round numeric value on blur - 42.11223344 with dp=3 becomes 42.112", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Concentration",
        type: "number",
        config: { decimal_max_places: 3 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Concentration") as HTMLInputElement;

      await user.type(input, "42.11223344");
      expect(input.value).toBe("42.11223344");

      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("42.112");
      });
    });

    it("should round 2.445 to 2.45 with dp=2 (standard rounding)", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Dose Rate",
        type: "number",
        config: { decimal_max_places: 2 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Dose Rate") as HTMLInputElement;

      await user.type(input, "2.445");
      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });
    });

    it("should NOT pad integers - 42 stays '42' not '42.000'", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Drug Dose",
        type: "number",
        config: { decimal_max_places: 3 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Drug Dose") as HTMLInputElement;

      await user.type(input, "42");
      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("42");
        expect(input.value).not.toBe("42.000");
      });
    });

    it("should NOT round if value within precision", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Precision Value",
        type: "number",
        config: { decimal_max_places: 6 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Precision Value") as HTMLInputElement;

      await user.type(input, "150.555556");
      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("150.555556");
      });
    });

    it("should NOT round during typing, only on blur", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        label: "Typing Test",
        type: "number",
        config: { decimal_max_places: 2 },
      });

      renderWithForm({ ui: <TextInput question={question} /> });

      const input = screen.getByLabelText("1. Typing Test") as HTMLInputElement;

      await user.type(input, "2.445");
      expect(input.value).toBe("2.445");

      await user.click(document.body);

      await waitFor(() => {
        expect(input.value).toBe("2.45");
      });
    });
  });
});
