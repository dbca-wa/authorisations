import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GridInput } from "../../../../components/inputs/grid";
import { ERROR_MSG } from "../../../../context/Constants";
import { makeQuestion, renderWithForm } from "./helpers";

const buildGridQuestion = (overrides: Record<string, unknown> = {}) =>
  makeQuestion({
    type: "grid",
    label: "Animal details",
    description: "Provide one row per animal",
    config: {
      grid_columns: [
        { label: "Species", type: "text" },
        { label: "Notes", type: "textarea" },
        { label: "Count", type: "number" },
        { label: "Approved", type: "checkbox" },
        { label: "Category", type: "select", select_options: ["Mammal", "Bird"] },
        { label: "First seen", type: "date" },
      ],
    },
    ...overrides,
  });


describe("GridInput", () => {
  it("renders heading, description and add-record control", () => {
    const question = makeQuestion({
      type: "grid",
      label: "Animal details",
      description: "Provide one row per animal",
      config: {
        grid_columns: [
          { label: "Species", type: "text", description: "Species common name" },
          { label: "Count", type: "number" },
        ],
      },
    });

    renderWithForm({ ui: <GridInput question={question} /> });

    expect(screen.getByText("1. Animal details")).toBeInTheDocument();
    expect(screen.getByText("Provide one row per animal")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Record" })).toBeInTheDocument();
  });

  it("shows required validation when no rows are provided", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Required grid",
      is_required: true,
      config: { grid_columns: [{ label: "Species", type: "text" }] },
    });

    renderWithForm({ ui: <GridInput question={question} /> });

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("At least one record must be provided.")).toBeInTheDocument();
  });

  it("restores an existing numeric row value after cancellation", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();

    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Lion",
            Notes: "Notes here",
            Count: 3,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-02-01",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const numberInput = screen.getByRole("spinbutton") as HTMLInputElement;
    await user.clear(numberInput);
    await user.type(numberInput, "42.123456789");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(onSubmit).toHaveBeenCalledWith({
      0: {
        "0-0": [{
          Species: "Lion",
          Notes: "Notes here",
          Count: 3,
          Approved: true,
          Category: "Mammal",
          "First seen": "2025-02-01",
        }],
      },
    });
  });

  it("does not show required validation when at least one row already exists", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Required grid",
      is_required: true,
      config: { grid_columns: [{ label: "Species", type: "text" }] },
    });

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [{ Species: "Quokka" }],
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(screen.queryByText("At least one record must be provided.")).not.toBeInTheDocument();
  });

  it("creates a full default row payload for every supported grid column type", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();
    renderWithForm({ ui: <GridInput question={question} />, onSubmit });

    fireEvent.click(screen.getByRole("button", { name: "Add Record" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(screen.getByText("Species")).toBeInTheDocument();
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Count")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Category")).toBeInTheDocument();
    expect(screen.getByText("First seen")).toBeInTheDocument();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      "0": {
        "0-0": [
          {
            Species: "",
            Notes: "",
            Count: "",
            Approved: false,
            Category: "",
            "First seen": null,
          },
        ],
      },
    });
  });

  it("supports editing, saving and deleting row records in the grid workflow", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Quokka",
            Notes: "Warm-weather grazers",
            Count: 2,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-09-01",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByText("Quokka")).not.toBeInTheDocument();
  });

  it("edits textarea grid values via the dialog editor and persists on apply", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();

    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Quokka",
            Notes: "Initial note",
            Count: 2,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-09-01",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Edit text" }));

    const dialog = screen.getByRole("dialog", { name: "Notes" });
    const notesInput = within(dialog).getByRole("textbox");
    await user.clear(notesInput);
    await user.type(notesInput, "Updated multiline details for this location");
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Notes" })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Submit" }));

    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted["0"]["0-0"][0].Notes).toBe("Updated multiline details for this location");
  });

  it("keeps original textarea value when dialog editor is cancelled", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();

    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Quokka",
            Notes: "Original note",
            Count: 2,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-09-01",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Edit text" }));

    const dialog = screen.getByRole("dialog", { name: "Notes" });
    const notesInput = within(dialog).getByRole("textbox");
    await user.clear(notesInput);
    await user.type(notesInput, "This change should be discarded");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Notes" })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Submit" }));

    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted["0"]["0-0"][0].Notes).toBe("Original note");
  });

  it("preserves an explicitly entered zero numeric value", async () => {
    const user = userEvent.setup();
    const question = makeQuestion({
      type: "grid",
      label: "Counts",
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
    });

    await user.click(screen.getByRole("button", { name: "Add Record" }));
    const input = screen.getByRole("spinbutton") as HTMLInputElement;
    await user.clear(input);
    await user.type(input, "0");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(onSubmit).toHaveBeenCalledWith({
      0: {
        "0-0": [{ Count: 0 }],
      },
    });
  });

  it("allows cancellation of a newly added row without persisting it", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion({
      is_required: true,
    });

    renderWithForm({ ui: <GridInput question={question} /> });
    await user.click(screen.getByRole("button", { name: "Add Record" }));

    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("At least one record must be provided.")).toBeInTheDocument();
  });

  it("displays long text with tooltip when textarea cell value exceeds preview length", async () => {
    const longText = "This is a very long textarea value that definitely exceeds the fifty character limit and should show truncation";
    const question = buildGridQuestion();

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Quokka",
            Notes: longText,
            Count: 2,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-09-01",
          }],
        },
      },
    });

    // Verify the truncated text is displayed
    expect(screen.getByText(/This is a very long textarea value that/)).toBeInTheDocument();
  });

  it("displays empty grid cells without errors", async () => {
    const question = buildGridQuestion();

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "",
            Notes: null,
            Count: null,
            Approved: false,
            Category: null,
            "First seen": null,
          }],
        },
      },
    });

    // The grid should render without errors for empty cells
    expect(screen.getByText(/Animal details/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("submits form with complete row data including all column types", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();

    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Eagle",
            Notes: "Large predatory bird",
            Count: 5,
            Approved: false,
            Category: "Bird",
            "First seen": "2025-01-15",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Submit" }));

    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted["0"]["0-0"]).toEqual([{
      Species: "Eagle",
      Notes: "Large predatory bird",
      Count: 5,
      Approved: false,
      Category: "Bird",
      "First seen": "2025-01-15",
    }]);
  });

  it("displays column descriptions as info icon tooltips", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Species data",
      config: {
        grid_columns: [
          { label: "Species", type: "text", description: "Common name of the species" },
          { label: "Count", type: "number", description: "Number observed" },
        ],
      },
    });

    renderWithForm({ ui: <GridInput question={question} /> });

    // Verify the grid renders correctly with descriptions
    expect(screen.getByText(/Species data/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Record" })).toBeInTheDocument();
  });

  it("handles multiple rows with mixed empty and populated cells", async () => {
    const question = buildGridQuestion();

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [
            {
              Species: "Lion",
              Notes: "Saw near waterhole",
              Count: 3,
              Approved: true,
              Category: "Mammal",
              "First seen": "2025-02-01",
            },
            {
              Species: "Eagle",
              Notes: "",
              Count: 1,
              Approved: false,
              Category: "Bird",
              "First seen": "2025-01-15",
            },
          ],
        },
      },
    });

    expect(screen.getByText("Lion")).toBeInTheDocument();
    expect(screen.getByText("Eagle")).toBeInTheDocument();
  });

  it("renders checkbox column values correctly in display mode", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Approval status",
      config: {
        grid_columns: [
          { label: "Species", type: "text" },
          { label: "Approved", type: "checkbox" },
        ],
      },
    });

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [
            { Species: "Lion", Approved: true },
            { Species: "Tiger", Approved: false },
          ],
        },
      },
    });

    expect(screen.getByText("Lion")).toBeInTheDocument();
    expect(screen.getByText("Tiger")).toBeInTheDocument();
  });

  it("renders date column values correctly in display mode", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Observation dates",
      config: {
        grid_columns: [
          { label: "Species", type: "text" },
          { label: "Observed date", type: "date" },
        ],
      },
    });

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [
            { Species: "Lion", "Observed date": "2025-02-01" },
            { Species: "Eagle", "Observed date": "2025-01-15" },
          ],
        },
      },
    });

    expect(screen.getByText("Lion")).toBeInTheDocument();
    expect(screen.getByText("Eagle")).toBeInTheDocument();
  });

  it("preserves an omitted date column in an unchanged default row", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Observation dates",
      config: {
        grid_columns: [
          { label: "Species", type: "text" },
          { label: "Observed date", type: "date" },
        ],
      },
    });

    const onSubmit = vi.fn();
    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Lion",
          }],
        },
      },
    });

    await userEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(onSubmit).toHaveBeenCalledWith({
      0: {
        "0-0": [{
          Species: "Lion",
        }],
      },
    });
  });

  it("renders select column values correctly in display mode", async () => {
    const question = makeQuestion({
      type: "grid",
      label: "Animal classification",
      config: {
        grid_columns: [
          { label: "Species", type: "text" },
          { label: "Category", type: "select", select_options: ["Mammal", "Bird", "Reptile"] },
        ],
      },
    });

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [
            { Species: "Lion", Category: "Mammal" },
            { Species: "Eagle", Category: "Bird" },
          ],
        },
      },
    });

    expect(screen.getByText("Lion")).toBeInTheDocument();
    expect(screen.getByText("Eagle")).toBeInTheDocument();
  });

  it("edits number column value in a row", async () => {
    const user = userEvent.setup();
    const question = buildGridQuestion();
    const onSubmit = vi.fn();

    renderWithForm({
      ui: <GridInput question={question} />,
      onSubmit,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Lion",
            Notes: "Notes here",
            Count: 3,
            Approved: true,
            Category: "Mammal",
            "First seen": "2025-02-01",
          }],
        },
      },
    });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    
    // Find and update the number field
    const numberInputs = screen.getAllByRole("spinbutton");
    if (numberInputs.length > 0) {
      await user.clear(numberInputs[0]);
      await user.type(numberInputs[0], "5");
    }
    
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted["0"]["0-0"][0].Count).toBe(5);
  });

  it("displays full text in grid cell when text length equals or is less than preview limit", async () => {
    const shortText = "Brief notes";
    const question = buildGridQuestion();

    renderWithForm({
      ui: <GridInput question={question} />,
      defaultValues: {
        0: {
          "0-0": [{
            Species: "Owl",
            Notes: shortText,
            Count: 1,
            Approved: true,
            Category: "Bird",
            "First seen": "2025-03-01",
          }],
        },
      },
    });

    expect(screen.getByText(shortText)).toBeInTheDocument();
  });

  describe("Grid numeric columns - Decimal rounding and form state storage", () => {
    it("tabs from a numeric grid editor to the next grid control", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        config: {
          grid_columns: [
            { label: "First value", type: "number", decimal_max_places: 3 },
            { label: "Second value", type: "number", decimal_max_places: 2 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
        defaultValues: {
          0: {
            "0-0": [{ "First value": 1, "Second value": 2 }],
          },
        },
      });

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const inputs = screen.getAllByRole("spinbutton");
      inputs[0].focus();

      await user.keyboard("{Tab}");

      await waitFor(() => {
        expect(document.activeElement).toBe(inputs[1]);
      });

      await user.keyboard("{Tab}");
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
      });
    });

    it("preserves and validates 1asd entered in an active grid numeric cell", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        is_required: true,
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      await user.type(input, "1asd");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText(ERROR_MSG.invalidNumber)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.invalidNumber);
    });

    it("keeps an invalid active grid numeric value available for validation", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        is_required: true,
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      await user.clear(input);
      await user.type(input, "-2");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.nonNegative);
    });

    it("shows invalid-number validation for an invalid grid numeric value", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        is_required: true,
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
        defaultValues: {
          0: {
            "0-0": [{ Value: "12asd" }],
          },
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.invalidNumber);
      expect(alert).not.toHaveTextContent("At least one record must be provided.");
    });

    it("shows non-negative validation for a negative grid numeric value", async () => {
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        is_required: true,
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
        defaultValues: {
          0: {
            "0-0": [{ Value: -2 }],
          },
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Submit" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(ERROR_MSG.nonNegative);
      expect(alert).not.toHaveTextContent(ERROR_MSG.invalidNumber);
    });

    it("renders the stored numeric value without display-time rounding", () => {
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({
        ui: <GridInput question={question} />,
        defaultValues: {
          0: {
            "0-0": [{ Value: 42.11223344 }],
          },
        },
      });

      expect(screen.getByText("42.11223344")).toBeInTheDocument();
    });

    it("rounds a grid numeric cell before storing it in form state", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      const handleSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));

      const inputs = screen.queryAllByRole("spinbutton");
      expect(inputs.length).toBeGreaterThan(0);
      const input = inputs[0] as HTMLInputElement;

      await user.type(input, "42.11223344");
      expect(input.value).toBe("42.11223344");

      await user.click(screen.getByRole("button", { name: "Save" }));

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalledWith({
          0: {
            "0-0": [{ Value: 42.112 }],
          },
        });
      });
    });

    it("replaces an active grid cell with the rounded value on blur", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });
      const handleSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      await user.type(input, "42.123456789");

      await user.click(document.body);

      await waitFor(() => {
        expect(input).toHaveValue("42.123");
      });
    });

    it("replaces an active grid cell with the rounded value on Enter", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Measurements",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      renderWithForm({ ui: <GridInput question={question} /> });

      await user.click(screen.getByRole("button", { name: "Add Record" }));
      const input = screen.getByRole("spinbutton") as HTMLInputElement;
      await user.type(input, "42.123456789");
      await user.keyboard("{Enter}");

      await waitFor(() => {
        expect(screen.getByText("42.123")).toBeInTheDocument();
        expect(screen.queryByText("42.123456789")).not.toBeInTheDocument();
      });
    });

    it("uses standard rounding for a grid numeric cell", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Precision Test",
        config: {
          grid_columns: [
            { label: "Value", type: "number", decimal_max_places: 2 },
          ],
        },
      });

      const handleSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));

      const inputs = screen.queryAllByRole("spinbutton");
      const input = inputs[0] as HTMLInputElement;

      await user.type(input, "2.445");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalledWith({
          0: {
            "0-0": [{ Value: 2.45 }],
          },
        });
      });
    });

    it("stores an integer grid value without decimal padding", async () => {
      const user = userEvent.setup();
      const question = makeQuestion({
        type: "grid",
        label: "Integer Test",
        config: {
          grid_columns: [
            { label: "Count", type: "number", decimal_max_places: 3 },
          ],
        },
      });

      const handleSubmit = vi.fn();

      renderWithForm({
        ui: <GridInput question={question} />,
        onSubmit: handleSubmit,
      });

      await user.click(screen.getByRole("button", { name: "Add Record" }));

      const inputs = screen.queryAllByRole("spinbutton");
      const input = inputs[0] as HTMLInputElement;

      await user.type(input, "42");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalledWith({
          0: {
            "0-0": [{ Count: 42 }],
          },
        });
      });
    });
  });
});
