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
import { NOT_PROVIDED } from '../../context/Constants';
import { type PrimitiveType } from "../../context/types/Generic";
import { Question, type IGridQuestionColumn } from "../../context/types/Questionnaire";
import { assert, roundToDecimalPlaces, formatNumberWithoutPadding, getNumberStep } from '../../context/Utils';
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

// Helper to convert date strings to Date objects for DataGrid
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
                    typeof newRow[column.label] === "string" || newRow[column.label] === null,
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
 * Inline number editor for grid columns with precision support.
 *
 * Features:
 * - Validates non-negative input
 * - Applies rounding only on blur (when user leaves the field)
 * - Supports HTML5 step attribute based on decimal_max_places
 */
const NumberEditCell = ({ 
    id, 
    field, 
    value, 
    api,
    decimalPlaces,
}: NumberEditCellProps) => {
    const [currentValue, setCurrentValue] = React.useState<string>(value?.toString() ?? '');

    const numberInputProps = {
        step: getNumberStep(currentValue || value, decimalPlaces),
        min: 0,
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const input = e.target.value;
        setCurrentValue(input);
        const numValue = input === '' ? null : parseFloat(input);
        // Validate non-negative
        if (numValue !== null && numValue < 0) return;
        // Store the raw value without rounding - rounding happens on blur
        api.setEditCellValue({ id, field, value: numValue });
    };

    const handleBlur = () => {
        // Apply rounding when user leaves the field
        if (value !== null && value !== undefined && typeof value === 'number') {
            const rounded = roundToDecimalPlaces(value, decimalPlaces);
            if (rounded !== value) {
                api.setEditCellValue({ id, field, value: rounded });
            }
        }
        api.stopCellEditMode({ id, field });
    };

    return (
        <TextField
            type="number"
            value={value ?? ''}
            onChange={handleChange}
            onBlur={handleBlur}
            autoFocus
            fullWidth
            size="small"
            slotProps={{ htmlInput: numberInputProps }}
        />
    );
};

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
                return question.o.is_required && rows.length === 0
                    ? "At least one record must be provided."
                    : true;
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
        const updatedRow = { ...newRow, _isNew: false };
        const updatedRowRecord = updatedRow as Record<string, unknown>;
        const previousRowRecord = previousRow as Record<string, unknown> | undefined;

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
    /**
     * Format a numeric value with the configured decimal places.
     * Used for displaying numbers in grid cells with proper precision.
     * Does not pad with zeros - shows the value as-is unless rounding is needed.
     */
    const formatNumber = (value: unknown, decimalPlaces: number | null | undefined): string => {
        if (value === null || value === undefined) return '';
        try {
            const numValue = typeof value === 'string' ? parseFloat(value) : value as number;
            if (isNaN(numValue)) return '';
            return formatNumberWithoutPadding(numValue, decimalPlaces);
        } catch {
            return '';
        }
    };

    /**
     * Get the appropriate render function for editing a grid cell based on column type.
     * Handles textarea (dialog) and number (inline with precision) edits.
     */
    const getRenderEditCell = (
        column: IGridQuestionColumn
    ): GridColDef['renderEditCell'] => {
        if (column.type === "textarea") {
            return (params: GridRenderEditCellParams) => 
                <LongTextDialogEditCell {...params} onApply={onLongTextApply} />;
        }
        if (column.type === "number") {
            return (params: GridRenderEditCellParams) => 
                <NumberEditCell {...params} decimalPlaces={column.decimal_max_places} />;
        }
        return undefined;
    };

    /**
     * Get the appropriate render function for displaying a grid cell based on column type.
     * Handles number formatting and text abbreviation for display-only cells.
     */
    const getRenderCell = (
        column: IGridQuestionColumn
    ): GridColDef['renderCell'] => {
        if (column.type === "number") {
            return (params: GridRenderCellParams) => 
                formatNumber(params.value, column.decimal_max_places);
        }
        const isColumnTextLike = column.type === "text" || column.type === "textarea" || column.type === "select";
        if (isColumnTextLike) {
            return renderLongTextCell;
        }
        return undefined;
    };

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

        return {
            field: column.label,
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
            renderCell: getRenderCell(column),
            renderEditCell: getRenderEditCell(column),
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