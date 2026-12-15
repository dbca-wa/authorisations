import AddIcon from '@mui/icons-material/Add';
import CancelIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import InfoIcon from '@mui/icons-material/Info';
import SaveIcon from '@mui/icons-material/Save';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from "@mui/material/Button";
import FormHelperText from '@mui/material/FormHelperText';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from "@mui/material/Typography";
import dayjs from 'dayjs';
import React from 'react';

import { GridActionsCellItem, Toolbar } from '@mui/x-data-grid/components';
import { DataGrid } from '@mui/x-data-grid/DataGrid';
import type {
    GridColDef,
    GridRenderCellParams,
    GridRenderEditCellParams,
    GridRowId,
    GridRowModel,
    GridRowModesModel,
    GridRowsProp,
    GridSlotProps
} from '@mui/x-data-grid/models';
import { GridRowModes } from '@mui/x-data-grid/models';
import { useController, type ValidateResult } from 'react-hook-form';
import { v6 as uuidv6 } from 'uuid';
import { useDialog } from '../../context/Hooks';
import { ERROR_MSG, NOT_PROVIDED } from '../../context/Constants';
import { type PrimitiveType } from "../../context/types/Generic";
import { Question, type IGridQuestionColumn } from "../../context/types/Questionnaire";
import { assert, roundToDecimalPlaces, getNumberStep } from '../../context/Utils';
import { HintButton } from '../Common';

// Declare custom props to pass to the footer component
// See https://mui.com/x/api/data-grid/data-grid/#data-grid-prop-slotProps
declare module '@mui/x-data-grid' {
    interface FooterPropsOverrides {
        setRows: (newRows: React.SetStateAction<GridRowsProp>) => void;
        setRowModesModel: (
            newModel: (oldModel: GridRowModesModel) => GridRowModesModel,
        ) => void;
        emptyRow: { [key: string]: PrimitiveType };
    }
}

/**
 * Convert persisted grid rows into DataGrid-ready rows.
 *
 * Adds internal row metadata and maps date-string cells to Date objects so the
 * DataGrid date column type can edit and display them correctly.
 */
const toGridRows = (value: GridRowsProp, question: Question): GridRowsProp => {
    // Check if value is an array
    if (!Array.isArray(value)) {
        return [];
    }

    // Map over each row and convert date strings to Date objects
    return value.map((row) => {
        const newRow: Record<string, unknown> = { _id: uuidv6(), _isNew: false, ...row, };
        question.o.config?.grid_columns?.forEach((column) => {
            if (column.type === "date") {
                assert(
                    typeof newRow[column.label] === "string"
                        || newRow[column.label] === null
                        || newRow[column.label] === undefined,
                    `Expected "${column.label}" to be a string or null, but got ${typeof newRow[column.label]}`
                );

                const cellValue = newRow[column.label];
                if (typeof cellValue === "string" && cellValue) {
                    newRow[column.label] = dayjs(cellValue).toDate();
                }
            }
        });
        return newRow;
    });
}

/**
 * Normalise grid numeric values before they enter React Hook Form.
 *
 * Blank values remain blank and finite non-negative values are rounded.
 * Invalid values remain unchanged so row validation can report them.
 */
const normaliseGridRow = (
    row: GridRowModel,
    columns: IGridQuestionColumn[],
): GridRowModel => {
    const normalisedRow = { ...row };

    columns.forEach((column) => {
        if (column.type !== "number") return;

        const rawValue = normalisedRow[column.label];
        if (rawValue === null || rawValue === undefined || rawValue === '') return;

        const numericValue = typeof rawValue === "number"
            ? rawValue
            : Number(rawValue);

        if (Number.isFinite(numericValue) && numericValue >= 0) {
            normalisedRow[column.label] = roundToDecimalPlaces(
                numericValue,
                column.decimal_max_places,
            );
        } else {
            normalisedRow[column.label] = rawValue;
        }
    });

    return normalisedRow;
};

/**
 * Return the grid number validation message for a raw cell value.
 *
 * Blank values are valid, finite non-negative values are valid, and invalid
 * or negative values return the shared error message used by grid validation.
 */
const getGridNumberError = (rawValue: unknown): string | undefined => {
    if (rawValue === null || rawValue === undefined || rawValue === '') return undefined;

    const numericValue = typeof rawValue === "number"
        ? rawValue
        : Number(rawValue);
    if (!Number.isFinite(numericValue)) return ERROR_MSG.invalidNumber;
    if (numericValue < 0) return ERROR_MSG.nonNegative;
    return undefined;
};

/**
 * Render a grid number value without precision formatting.
 *
 * Invalid values remain visible and are marked with a tooltip describing the
 * validation error, while valid values display exactly as stored.
 */
const renderGridNumberCell = ({ value }: GridRenderCellParams) => {
    if (value === null || value === undefined) return "";

    const validationError = getGridNumberError(value);
    const text = String(value);
    if (!validationError) return text;

    return (
        <Tooltip title={validationError}>
            <span className="text-red-600">{text}</span>
        </Tooltip>
    );
};

/**
 * Provide a concise preview for long-text grid cells in read mode.
 */
const getLongTextPreview = (value: unknown, maxLength = 50): string => {
    const text = typeof value === "string" ? value : "";

    if (text.length <= maxLength) {
        return text;
    }

    return `${text.slice(0, maxLength).trimEnd()}...`;
};

/**
 * Render long-text grid values with an abbreviated preview and full tooltip.
 */
const renderLongTextCell = ({ value }: GridRenderCellParams) => {
    const text = typeof value === "string" ? value : "";
    const preview = getLongTextPreview(text);

    const span = (
        <span className="whitespace-pre-wrap! wrap-break-word">
            {preview ? preview : <span className="italic text-[#666]">{NOT_PROVIDED}</span>}
        </span>
    );

    // Only show tooltip for truncated values.
    if (!text || preview === text) {
        return span;
    }

    return (
        <Tooltip
            title={text}
            slotProps={{
                tooltip: {
                    className: "w-[56rem]! max-w-[56rem]! whitespace-pre-wrap wrap-break-word max-h-96 overflow-y-auto",
                }
            }}
        >
            {span}
        </Tooltip>
    );
};

type LongTextDialogEditCellProps = GridRenderEditCellParams & {
    onApply: (id: GridRowId, field: string, value: string) => void;
};

/**
 * Dialog-based editor for long-text grid columns.
 *
 * Keeps row height stable while allowing explicit full-size editing for multiline content.
 */
const LongTextDialogEditCell = ({ id, field, value, onApply }: LongTextDialogEditCellProps) => {
    const { showDialog, hideDialog } = useDialog();
    const draftInputRef = React.useRef<HTMLInputElement | null>(null);

    const handleOpen = () => {
        const initialValue = typeof value === "string" ? value : "";

        showDialog({
            title: String(field),
            content:
                <Box className="w-6xl">
                    <TextField
                        fullWidth
                        multiline
                        minRows={8}
                        margin="dense"
                        inputRef={draftInputRef}
                        defaultValue={initialValue}
                        aria-label={String(field)}
                    />
                </Box>,
            actions: (
                <>
                    <Button onClick={handleCancel}>Cancel</Button>
                    <Button variant="contained" onClick={handleApply}>Apply</Button>
                </>
            ),
            onOpen: () => draftInputRef.current?.focus(),
        });
    };

    const handleCancel = () => {
        hideDialog();
    };

    const handleApply = () => {
        const draftValue = draftInputRef.current?.value ?? "";
        onApply(id, String(field), draftValue);
        hideDialog();
    };

    return (
        <Box className="mx-auto">
            <Button
                size="small"
                variant="text"
                color="secondary"
                startIcon={<EditIcon />}
                onClick={handleOpen}
            >
                Edit text
            </Button>
        </Box>
    );
};

type NumberEditCellProps = GridRenderEditCellParams & {
    decimalPlaces: number | null | undefined;
};

/**
 * Edit a grid number through MUI's native row edit lifecycle.
 *
 * The raw value remains editable; blur replaces it with the rounded JSON
 * number, while processRowUpdate provides the final row-level fallback.
 */
const NumberEditCell = ({
    id,
    field,
    value,
    api,
    decimalPlaces,
}: NumberEditCellProps) => {
    const validationError = getGridNumberError(value);

    const commitValue = (rawValue: unknown) => {
        if (rawValue === null || rawValue === undefined || rawValue === '') {
            api.setEditCellValue({ id, field, value: '' });
            return;
        }

        const numericValue = typeof rawValue === "number"
            ? rawValue
            : Number(rawValue);

        if (getGridNumberError(rawValue)) {
            api.setEditCellValue({ id, field, value: String(rawValue) });
            return;
        }

        api.setEditCellValue({
            id,
            field,
            value: roundToDecimalPlaces(numericValue, decimalPlaces),
        });
    };

    return (
        <TextField
            type="text"
            value={value ?? ''}
            error={validationError !== undefined}
            helperText={validationError}
            onChange={(event) => {
                const rawValue = event.target.value;
                api.setEditCellValue({
                    id,
                    field,
                    value: rawValue === '' ? '' : rawValue,
                });
            }}
            onKeyDown={(event) => {
                if (event.key !== "Tab") return;

                event.preventDefault();
                event.stopPropagation();

                const currentCell = event.currentTarget.closest('[role="gridcell"]');
                const nextCell = event.shiftKey
                    ? currentCell?.previousElementSibling
                    : currentCell?.nextElementSibling;
                const nextControl = nextCell?.querySelector<HTMLElement>('input, button');
                nextControl?.focus();
            }}
            onBlur={(event) => commitValue(event.target.value)}
            autoFocus
            fullWidth
            size="small"
            slotProps={{
                htmlInput: {
                    role: "spinbutton",
                    inputMode: "decimal",
                    step: getNumberStep(value, decimalPlaces),
                    min: 0,
                },
            }}
        />
    );
};

/**
 * Create the edit-cell renderer for a grid number column.
 */
const renderGridNumberEditCell = (
    decimalPlaces: number | null | undefined,
) => (params: GridRenderEditCellParams) => (
    <NumberEditCell {...params} decimalPlaces={decimalPlaces} />
);

/**
 * Create the edit-cell renderer for a grid long-text column.
 */
const renderGridLongTextEditCell = (
    onApply: (id: GridRowId, field: string, value: string) => void,
) => (params: GridRenderEditCellParams) => (
    <LongTextDialogEditCell {...params} onApply={onApply} />
);

/**
 * Render a grid question input with row editing, validation, and form syncing.
 *
 * Owns DataGrid row state and keeps React Hook Form values aligned with edited
 * rows, including date serialisation and numeric canonicalisation.
 */
export const GridInput = ({
    question,
}: {
    question: Readonly<Question>,
}) => {
    const longTextFields = React.useMemo(
        () => (question.o.config?.grid_columns ?? [])
            .filter((column) => column.type === "textarea")
            .map((column) => column.label),
        [question]
    );

    const { field, fieldState } = useController({
        name: question.key,
        defaultValue: [],
        rules: {
            validate: (): ValidateResult => {
                if (question.o.is_required && rows.length === 0) {
                    return "At least one record must be provided.";
                }

                for (const row of rows) {
                    for (const column of question.o.config?.grid_columns ?? []) {
                        if (column.type !== "number") continue;

                        const rawValue = row[column.label];
                        const validationError = getGridNumberError(rawValue);
                        if (validationError) return validationError;
                    }
                }

                return true;
            }
        },
    })

    // Populate rows with state from the form controller
    const [rows, _setRows] = React.useState<GridRowsProp>(
        toGridRows(field.value, question)
    );

    // Attach the react-hook-form `onChange()` update to keep it in sync
    const setRows = (newRows: React.SetStateAction<GridRowsProp>): void => {
        // Support both function and value for setState
        const updatedRows = typeof newRows === "function"
            ? (newRows as (prev: GridRowsProp) => GridRowsProp)(rows)
            : newRows;

        // Update the react state value
        _setRows(updatedRows);

        // Convert Date objects to YYYY-MM-DD strings for form state
        const formRows = updatedRows.map((row) => {
            // Do create a new array to avoid mutating the original state
            // also remove the internal _id and _isNew fields
            const { _id, _isNew, ...newRow } = row;
            question.o.config?.grid_columns?.forEach((column) => {
                if (column.type === "date" && newRow[column.label] instanceof Date) {
                    newRow[column.label] = dayjs(newRow[column.label]).format('YYYY-MM-DD');
                }
            });
            return newRow;
        });

        // Sync with react-hook-form
        field.onChange(formRows);
    }

    // State for DataGrid row editing mode
    const [rowModesModel, setRowModesModel] = React.useState<GridRowModesModel>({});
    const handleRowModesModelChange = (newRowModesModel: GridRowModesModel) => {
        setRowModesModel(newRowModesModel);
    };

    // const handleRowEditStop: GridEventListener<'rowEditStop'> = (params, event) => {
    //     console.log("row turns to view mode:", params, event);
    // };

    const processRowUpdate = (newRow: GridRowModel) => {
        const previousRow = rows.find((row) => row._id === newRow._id);
        const updatedRow = normaliseGridRow(
            { ...newRow, _isNew: false },
            question.o.config?.grid_columns ?? [],
        );
        const updatedRowRecord = updatedRow as Record<string, unknown>;
        const previousRowRecord = previousRow as Record<string, unknown> | undefined;

        // Preserve the grid's existing blank-value contract for untouched numeric fields.
        question.o.config?.grid_columns?.forEach((column) => {
            if (
                column.type === "number"
                && updatedRowRecord[column.label] === null
                && previousRowRecord?.[column.label] === ''
            ) {
                updatedRowRecord[column.label] = '';
            }
        });

        // Preserve textarea edits coming from the dialog when DataGrid commits the row model.
        longTextFields.forEach((fieldName) => {
            if (previousRowRecord && fieldName in previousRowRecord) {
                updatedRowRecord[fieldName] = previousRowRecord[fieldName];
            }
        });

        setRows(rows.map((row) => (row._id === newRow._id ? updatedRow : row)));
        return updatedRow;
    };

    // Create an empty row for adding new record functionality
    const emptyRow = getEmptyRow(question);

    // Row editing edit handler
    const handleEditClick = (id: GridRowId) => () => {
        setRowModesModel({ ...rowModesModel, [id]: { mode: GridRowModes.Edit } });
    };

    // Row editing save handler
    const handleSaveClick = (id: GridRowId) => () => {
        setRowModesModel({ ...rowModesModel, [id]: { mode: GridRowModes.View } });
    };

    // Row editing delete handler
    const handleDeleteClick = (id: GridRowId) => () => {
        setRows(rows.filter((row) => row._id !== id));
    };

    // Row editing cancel handler
    const handleCancelClick = (id: GridRowId) => () => {
        setRowModesModel({
            ...rowModesModel,
            [id]: { mode: GridRowModes.View, ignoreModifications: true },
        });

        const editedRow = rows.find((row) => row._id === id);
        if (editedRow!._isNew) {
            setRows(rows.filter((row) => row._id !== id));
        }
    };

    // Define column definitions for the DataGrid
    const columns: GridColDef[] = getHeaders({
        question,
        rowModesModel,
        handleEditClick,
        handleDeleteClick,
        handleSaveClick,
        handleCancelClick,
        onLongTextApply: (id, field, value) => {
            setRows((previousRows) => previousRows.map((row) => (
                row._id === id ? { ...row, [field]: value } : row
            )));
        },
    });

    return (
        <Box className="w-full">
            <Typography variant="h6">
                {question.labelText}
                {question.o.config?.hint && <HintButton hint={question.o.config.hint} />}
            </Typography>
            <DataGrid
                getRowId={(row) => row._id}
                rows={rows}
                columns={columns}
                editMode="row"
                rowModesModel={rowModesModel}
                // Disable the the column features, sorting, filtering, etc.
                disableColumnFilter={true}
                disableColumnSorting={true}
                disableColumnMenu={true}
                disableColumnResize={true}
                // Autosizing is glitching; using fluid with with header `flex` property
                disableAutosize={true}
                onRowModesModelChange={handleRowModesModelChange}
                // onRowEditStop={handleRowEditStop}
                processRowUpdate={processRowUpdate}
                // Replace the default footer with a custom one
                hideFooter={false}
                hideFooterSelectedRowCount={true}
                hideFooterPagination={true}
                slots={{ footer: CustomFooterComponent }}
                slotProps={{
                    footer: { setRows, setRowModesModel, emptyRow },
                }}
                // display: 'grid' is required for auto-shrinking when sidebar is closed
                // https://stackoverflow.com/questions/77902885/width-of-the-mui-x-data-grid-becoming-larger-than-the-parent-space-and-stretchin
                sx={{ display: 'grid' }}
            />
            {fieldState.invalid &&
                <Alert severity="error" sx={{ mt: 1 }}>
                    {fieldState.error?.message}
                </Alert>
            }
            {question.o.description &&
                <FormHelperText>
                    {question.o.description}
                </FormHelperText>
            }
        </Box>
    );
}


/**
 * Build DataGrid column definitions from questionnaire grid configuration.
 *
 * Maps domain column types to DataGrid column types and wires cell renderers
 * and row action handlers for edit, save, cancel, and delete workflows.
 */
const getHeaders = ({
    question,
    rowModesModel,
    onLongTextApply,
    handleEditClick,
    handleDeleteClick,
    handleSaveClick,
    handleCancelClick,
}: {
    question: Question;
    rowModesModel: GridRowModesModel;
    onLongTextApply: (id: GridRowId, field: string, value: string) => void;
    handleEditClick: (id: GridRowId) => () => void;
    handleDeleteClick: (id: GridRowId) => () => void;
    handleSaveClick: (id: GridRowId) => () => void;
    handleCancelClick: (id: GridRowId) => () => void;
}): GridColDef[] => {
    const columns: GridColDef[] = (question.o.config?.grid_columns || []).map((column, _) => {
        // Corresponding column type
        let columnType: GridColDef['type'];
        switch (column.type) {
            case "number":
                columnType = "number";
                break;
            case "checkbox":
                columnType = "boolean";
                break;
            case "select":
                columnType = "singleSelect";
                break;
            case "textarea":
                columnType = "longText";
                break;
            case "date":
                columnType = "date";
                break;
            default:
                columnType = "string";
        }

        const columnFlex = columnType === "boolean" ? 0.5 : 1;
        const isColumnTextLike = columnType === "string" || columnType === "singleSelect" || columnType === "longText";
        const renderEditCell = columnType === "longText"
            ? renderGridLongTextEditCell(onLongTextApply)
            : columnType === "number"
                ? renderGridNumberEditCell(column.decimal_max_places)
                : undefined;
        const renderCell = columnType === "number"
            ? renderGridNumberCell
            : isColumnTextLike
                ? renderLongTextCell
                : undefined;

        return {
            field: column.label,
            valueParser: columnType === "number"
                ? (value: unknown) => value
                : undefined,
            // Add info icon next to text if it has a description
            renderHeader: () => column.description ? (
                <Tooltip title={column.description}>
                    <span style={{ display: "inline-flex", alignItems: "start" }}>
                        {column.label}
                        <InfoIcon fontSize="inherit" style={{ marginLeft: 4 }} />
                    </span>
                </Tooltip>
            ) : column.label,
            description: column.description,
            // Material UI column attributes
            type: columnType,
            valueOptions: columnType === "singleSelect" && column.select_options
                ? column.select_options
                : undefined,
            renderCell,
            renderEditCell: renderEditCell,
            editable: true,
            sortable: false,
            headerAlign: "center",
            flex: columnFlex,
        }
    });
    // console.log("Grid columns:", columns);

    // The actions column for editing and deleting rows
    columns.push({
        type: "actions",
        field: "actions",
        // No header name for the actions column
        headerName: "",
        flex: 0.5,
        getActions: ({ id }) => getEditActions({
            id,
            isInEditMode: rowModesModel[id]?.mode === GridRowModes.Edit,
            handleEditClick,
            handleDeleteClick,
            handleSaveClick,
            handleCancelClick,
        }),
    })

    return columns;
}

/**
 * Create a new default row object for the configured grid columns.
 *
 * Uses type-aware defaults so newly added rows begin in a valid editable
 * state while preserving the existing form contract.
 */
const getEmptyRow = (question: Question) => {
    const row: { [key: string]: PrimitiveType } = {};
    // Populate the row with values
    question.o.config?.grid_columns?.forEach((column, _) => {
        // Default to boolean false for checkboxes
        if (column.type === "checkbox") {
            row[column.label] = false;
            return;
        }

        // Default to not selected for date
        if (column.type === "date") {
            row[column.label] = null;
            return;
        }

        // Default to empty string for other types
        row[column.label] = '';
    });
    return row;
}

/**
 * Return row action items for DataGrid action columns.
 *
 * Switches between edit-mode actions (save/cancel) and view-mode actions
 * (edit/delete) based on the row mode.
 */
const getEditActions = ({
    id,
    isInEditMode,
    handleEditClick,
    handleDeleteClick,
    handleSaveClick,
    handleCancelClick,
}: {
    id: GridRowId;
    isInEditMode: boolean;
    handleEditClick: (id: GridRowId) => () => void;
    handleDeleteClick: (id: GridRowId) => () => void;
    handleSaveClick: (id: GridRowId) => () => void;
    handleCancelClick: (id: GridRowId) => () => void;
}) => {

    if (isInEditMode) {
        return [
            <GridActionsCellItem
                key={`${id}-save`}
                icon={<SaveIcon />}
                label="Save"
                onClick={handleSaveClick(id)}
            />,
            <GridActionsCellItem
                key={`${id}-cancel`}
                icon={<CancelIcon />}
                label="Cancel"
                className="textPrimary"
                onClick={handleCancelClick(id)}
                color="inherit"
            />,
        ];
    }

    return [
        <GridActionsCellItem
            key={`${id}-edit`}
            icon={<EditIcon />}
            label="Edit"
            className="textPrimary"
            onClick={handleEditClick(id)}
            color="inherit"
        />,
        <GridActionsCellItem
            key={`${id}-delete`}
            icon={<DeleteIcon />}
            label="Delete"
            onClick={handleDeleteClick(id)}
            color="inherit"
        />,
    ];
}


/**
 * Render the custom grid footer with an "Add Record" action.
 *
 * Appends a new row using configured defaults and immediately opens row edit
 * mode, focusing the first editable field.
 */
const CustomFooterComponent = (props: GridSlotProps['footer']) => {
    const { setRows, setRowModesModel, emptyRow } = props;
    // First field to focus on
    const firstField = Object.keys(emptyRow)[0];

    const handleClick = () => {
        // The new row ID
        const newId = uuidv6();

        setRows((oldRows) => [
            ...oldRows,
            { _id: newId, ...emptyRow, _isNew: true },
        ]);

        setRowModesModel((oldModel) => ({
            ...oldModel,
            [newId]: { mode: GridRowModes.Edit, fieldToFocus: firstField },
        }));
    };

    return (
        <Toolbar>
            <Button variant="outlined" startIcon={<AddIcon />} onClick={handleClick}>
                Add Record
            </Button>
        </Toolbar>
    );
}