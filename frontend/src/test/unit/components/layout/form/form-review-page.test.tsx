import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FormReviewPage } from "../../../../../components/layout/form/FormReviewPage";
import { makeQuestionnaire } from "../../../fixtures";

import type { IFormAnswers } from "../../../../../context/types/Application";
import type { IQuestionnaire } from "../../../../../context/types/Questionnaire";

const {
  submitApplicationMock,
  showSnackbarMock,
  turnstileRenderMock,
  fireConfettiEffectMock,
} = vi.hoisted(() => ({
  submitApplicationMock: vi.fn(),
  showSnackbarMock: vi.fn(),
  turnstileRenderMock: vi.fn(),
  fireConfettiEffectMock: vi.fn(),
}));

vi.mock("../../../../../context/ApiManager", () => ({
  ApiManager: {
    submitApplication: submitApplicationMock,
  },
}));

vi.mock("../../../../../context/Hooks", () => ({
  useSnackbar: () => ({ showSnackbar: showSnackbarMock }),
}));

vi.mock("../../../../../context/TurnstileManager", () => ({
  TurnstileManager: {
    render: turnstileRenderMock,
  },
}));

vi.mock("../../../../../context/confettiEffect", () => ({
  fireConfettiEffect: fireConfettiEffectMock,
}));

vi.mock("../../../../../components/Common", () => ({
  FileAttachmentList: ({ attachments }: { attachments: Array<{ name: string }> }) => (
    <div data-testid="file-list">{attachments.map((attachment) => attachment.name).join(",")}</div>
  ),
}));

const renderWithForm = ({
  defaultValues,
  userCanEdit,
  setUserCanEdit,
  questionnaireOverride,
}: {
  defaultValues: IFormAnswers;
  userCanEdit: boolean;
  setUserCanEdit: React.Dispatch<React.SetStateAction<boolean>>;
  questionnaireOverride?: IQuestionnaire;
}) => {
  const defaultQuestionnaire = makeQuestionnaire({
    document: {
      schema_version: "2025.07-1",
      steps: [
        {
          title: "Applicant details",
          description: "",
          sections: [
            {
              title: "Identity",
              description: "",
              questions: [
                {
                  label: "Applicant name",
                  type: "text",
                  is_required: true,
                },
                {
                  label: "Date of birth",
                  type: "date",
                  is_required: false,
                },
              ],
            },
          ],
        },
      ],
    },
  });
  const questionnaire = questionnaireOverride ?? defaultQuestionnaire.document;

  const Wrapper = ({ children }: { children: React.ReactNode }) => {
    const methods = useForm<IFormAnswers>({ defaultValues });
    return <FormProvider {...methods}>{children}</FormProvider>;
  };

  return render(
    <Wrapper>
      <FormReviewPage
        userCanEdit={userCanEdit}
        setUserCanEdit={setUserCanEdit}
        questionnaire={questionnaire}
        attachments={[]}
        applicationKey="app-1"
        handleSubmit={(nextStep) => async () => {
          void nextStep;
        }}
      />
    </Wrapper>,
  );
};

describe("FormReviewPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("submits after verification and confirmation, then displays submission modal", async () => {
    const setUserCanEdit = vi.fn();
    submitApplicationMock.mockResolvedValue({ key: "app-1" });
    turnstileRenderMock.mockImplementation(async (_container: unknown, callbacks: { onSuccess?: (token: string) => void }) => {
      callbacks.onSuccess?.("token-123");
      return "widget-1";
    });

    renderWithForm({
      defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
      userCanEdit: true,
      setUserCanEdit,
    });

    const confirmCheckbox = await screen.findByLabelText(/I confirm that the information provided/i);
    fireEvent.click(confirmCheckbox);

    const submitButton = screen.getByRole("button", { name: "Submit Application" });
    expect(submitButton).toBeEnabled();

    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(submitApplicationMock).toHaveBeenCalledWith("app-1", "token-123");
    });
    
    // Verify modal is displayed after submission
    await waitFor(() => {
      expect(screen.getByText("Application Successfully Submitted")).toBeInTheDocument();
      expect(screen.getByText(/locked in read-only mode/i)).toBeInTheDocument();
    });
    
    expect(setUserCanEdit).toHaveBeenCalledWith(false);
    expect(fireConfettiEffectMock).toHaveBeenCalledWith(5);
  });

  it("shows verification error text when Turnstile reports an error", async () => {
    const setUserCanEdit = vi.fn();
    turnstileRenderMock.mockImplementation(async (_container: unknown, callbacks: { onError?: () => void }) => {
      callbacks.onError?.();
      return "widget-1";
    });

    renderWithForm({
      defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
      userCanEdit: true,
      setUserCanEdit,
    });

    expect(await screen.findByText(/Verification failed:/i)).toBeInTheDocument();
    expect(submitApplicationMock).not.toHaveBeenCalled();
  });

  it("does not initialise Turnstile in read-only mode and displays modal", () => {
    const setUserCanEdit = vi.fn();

    renderWithForm({
      defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
      userCanEdit: false,
      setUserCanEdit,
    });

    expect(turnstileRenderMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Verification failed:/i)).not.toBeInTheDocument();
    
    // Modal should be displayed when userCanEdit is false
    expect(screen.getByText("Application Successfully Submitted")).toBeInTheDocument();
    
    // Submit button should be present but disabled
    const submitButton = screen.getByRole("button", { name: "Submit Application", hidden: true });
    expect(submitButton).toBeDisabled();
  });

  it("shows loading indicator on submit button during submission and disables it", async () => {
    const setUserCanEdit = vi.fn();
    let resolveSubmission!: (value: { key: string }) => void;
    const submissionPromise = new Promise<{ key: string }>((resolve) => {
      resolveSubmission = resolve;
    });
    submitApplicationMock.mockReturnValue(submissionPromise);
    turnstileRenderMock.mockImplementation(async (_container: unknown, callbacks: { onSuccess?: (token: string) => void }) => {
      callbacks.onSuccess?.("token-123");
      return "widget-1";
    });

    renderWithForm({
      defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
      userCanEdit: true,
      setUserCanEdit,
    });

    const confirmCheckbox = await screen.findByLabelText(/I confirm that the information provided/i);
    fireEvent.click(confirmCheckbox);

    const submitButton = screen.getByRole("button", { name: "Submit Application" });
    expect(submitButton).toBeEnabled();

    fireEvent.click(submitButton);

    // During submission, button should be disabled
    await waitFor(() => {
      expect(submitButton).toBeDisabled();
    });

    // Resolve the submission
    resolveSubmission({ key: "app-1" });

    // After submission completes, modal should appear
    await waitFor(() => {
      expect(screen.getByText("Application Successfully Submitted")).toBeInTheDocument();
    });
  });

  it("re-enables submit button if submission fails", async () => {
    const setUserCanEdit = vi.fn();
    submitApplicationMock.mockRejectedValue(
      new Error("Submission failed")
    );
    turnstileRenderMock.mockImplementation(async (_container: unknown, callbacks: { onSuccess?: (token: string) => void }) => {
      callbacks.onSuccess?.("token-123");
      return "widget-1";
    });

    renderWithForm({
      defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
      userCanEdit: true,
      setUserCanEdit,
    });

    const confirmCheckbox = await screen.findByLabelText(/I confirm that the information provided/i);
    fireEvent.click(confirmCheckbox);

    const submitButton = screen.getByRole("button", { name: "Submit Application" });
    fireEvent.click(submitButton);

    // Wait for submission to fail and error message to appear
    await waitFor(() => {
      expect(showSnackbarMock).toHaveBeenCalledWith(
        expect.stringContaining("Failed to submit"),
        "error",
      );
    });

    // Button should be re-enabled after failure
    expect(submitButton).toBeEnabled();

    // Modal should NOT appear after failure
    expect(screen.queryByText("Application Successfully Submitted")).not.toBeInTheDocument();
  });



  describe("Turnstile Integration", () => {
    it("disables submit button when Turnstile token is missing", async () => {
      const setUserCanEdit = vi.fn();
      // Mock Turnstile to NOT provide a token
      turnstileRenderMock.mockImplementation(async () => {
        // Simulate no token being generated
        return "widget-1";
      });

      renderWithForm({
        defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
        userCanEdit: true,
        setUserCanEdit,
      });

      // Confirmation checkbox
      const confirmCheckbox = await screen.findByLabelText(/I confirm that the information provided/i);
      fireEvent.click(confirmCheckbox);

      // Submit button should still be disabled without Turnstile token
      const submitButton = screen.getByRole("button", { name: "Submit Application" });
      expect(submitButton).toBeDisabled();
    });

    it("handles Turnstile widget container initialization error gracefully", async () => {
      const setUserCanEdit = vi.fn();
      // Mock Turnstile render to be called (but container ref might be null in some edge case)
      turnstileRenderMock.mockImplementation(async () => {
        return "widget-1";
      });

      renderWithForm({
        defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-05-22" } },
        userCanEdit: true,
        setUserCanEdit,
      });

      // Verify that Turnstile render was attempted
      await waitFor(() => {
        expect(turnstileRenderMock).toHaveBeenCalled();
      });

      // Submit button should be disabled without successful verification
      const submitButton = screen.getByRole("button", { name: "Submit Application" });
      expect(submitButton).toBeDisabled();
    });
  });

  describe("date formatting in review page", () => {
    it("displays date values in human-readable format (D MMMM YYYY)", async () => {
      const setUserCanEdit = vi.fn();
      renderWithForm({
        defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2025-10-28" } },
        userCanEdit: false,
        setUserCanEdit,
      });

      // Date should be displayed as "28 October 2025"
      const dateText = await screen.findByText("28 October 2025");
      expect(dateText).toBeInTheDocument();
    });

    it("displays single-digit day dates correctly", async () => {
      const setUserCanEdit = vi.fn();
      renderWithForm({
        defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2025-10-05" } },
        userCanEdit: false,
        setUserCanEdit,
      });

      // Date should be displayed as "5 October 2025" without leading zero
      const dateText = await screen.findByText("5 October 2025");
      expect(dateText).toBeInTheDocument();
    });

    it("displays January dates correctly", async () => {
      const setUserCanEdit = vi.fn();
      renderWithForm({
        defaultValues: { 0: { "0-0": "Jane Doe", "0-1": "2026-01-15" } },
        userCanEdit: false,
        setUserCanEdit,
      });

      // Date should be displayed as "15 January 2026"
      const dateText = await screen.findByText("15 January 2026");
      expect(dateText).toBeInTheDocument();
    });
  });

  describe("numeric display", () => {
    const numericQuestionnaire: IQuestionnaire = {
      schema_version: "2025.07-1",
      steps: [
        {
          title: "Measurements",
          description: "",
          sections: [
            {
              title: "Values",
              description: "",
              questions: [
                {
                  label: "Root concentration",
                  type: "number",
                  is_required: false,
                  config: { decimal_max_places: 3 },
                },
                {
                  label: "Grid concentrations",
                  type: "grid",
                  is_required: false,
                  config: {
                    grid_columns: [
                      {
                        label: "Concentration",
                        type: "number",
                        decimal_max_places: 3,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    it("displays stored root and grid numeric values without additional rounding", () => {
      renderWithForm({
        defaultValues: {
          0: {
            "0-0": 42.11223344,
            "0-1": [{ Concentration: 7.456789 }],
          },
        },
        userCanEdit: false,
        setUserCanEdit: vi.fn(),
        questionnaireOverride: numericQuestionnaire,
      });

      expect(screen.getByText("42.11223344")).toBeInTheDocument();
      expect(screen.getByText("7.456789")).toBeInTheDocument();
    });
  });

  describe("dependent question visibility", () => {
    const dependentQuestionnaire: IQuestionnaire = {
      schema_version: "2025.07-1",
      steps: [
        {
          title: "Step 1",
          description: "",
          sections: [
            {
              title: "Section 1",
              description: "",
              questions: [
                {
                  label: "Do you have approval?",
                  type: "select",
                  is_required: true,
                  config: { select_options: ["No", "Yes"] },
                },
                {
                  label: "Approval details",
                  type: "text",
                  is_required: true,
                  config: { dependent_step: 1 },
                },
              ],
            },
          ],
        },
      ],
    };

    it("hides dependent question in review output when parent value is 'no' (case-insensitive)", () => {
      const setUserCanEdit = vi.fn();
      renderWithForm({
        defaultValues: { 0: { "0-0": "NO", "0-1": "" } },
        userCanEdit: false,
        setUserCanEdit,
        questionnaireOverride: dependentQuestionnaire,
      });

      expect(screen.queryByText("2. Approval details *")).not.toBeInTheDocument();
      expect(screen.queryByText("(Not provided)")).not.toBeInTheDocument();
    });

    it("shows dependent question in review output when parent value is truthy", () => {
      const setUserCanEdit = vi.fn();
      renderWithForm({
        defaultValues: { 0: { "0-0": "Yes", "0-1": "Permit 123" } },
        userCanEdit: false,
        setUserCanEdit,
        questionnaireOverride: dependentQuestionnaire,
      });

      expect(screen.getByText("2. Approval details *")).toBeInTheDocument();
      expect(screen.getByText("Permit 123")).toBeInTheDocument();
    });
  });
});
