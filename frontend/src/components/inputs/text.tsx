import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

import { Controller } from "react-hook-form";
import { ERROR_MSG } from "../../context/Constants";
import { Question } from "../../context/types/Questionnaire";
import { roundToDecimalPlaces, getNumberStep } from "../../context/Utils";
import { HintButton } from "../Common";


/**
 * Render a text or numeric form field and normalise numeric answers at the input boundary.
 */
export const TextInput = ({
    question,
}: {
    question: Readonly<Question>,
}) => {

    // Define textarea-specific props conditionally. If the type is not 'textarea',
    // this will be an empty object, and spreading it will do nothing.
    const textAreaProps = question.o.type === "textarea" ? {
        multiline: true,
        minRows: 3,
        maxRows: 20,
    } : {};

    // For number inputs, derive step and other numeric-specific attributes
    const isNumberType = question.o.type === "number";
    const decimalPlaces = question.o.config?.decimal_max_places ?? 0;

    return <Controller
        name={question.key}
        // React controlled vs uncontrolled warning fix:
        // This registers the field with an empty string if no
        // value is provided in the form's defaultValues. This ensures the
        // submitted data contains an empty string instead of undefined.
        defaultValue=""
        rules={{
            required: !isNumberType && question.o.is_required ? ERROR_MSG.required : false,
            /** Validate numeric input without changing its canonical value. */
            validate: isNumberType ? (value: string | number) => {
                const inputElement = document.getElementById(`field-${question.key}`) as HTMLInputElement | null;
                if (inputElement?.validity.badInput) return ERROR_MSG.invalidNumber;
                if (!value && value !== 0) {
                    return question.o.is_required ? ERROR_MSG.required : true;
                }
                const num = typeof value === "string" ? Number(value) : value;
                if (!Number.isFinite(num)) return ERROR_MSG.invalidNumber;
                if (num < 0) return ERROR_MSG.nonNegative;
                return true;
            } : undefined,
        }}
        render={({ field, fieldState }) => (
            <Box className="w-full">
                <Typography variant="h6" component="label" htmlFor={"field-" + question.key}>
                    {question.labelText}
                    {question.o.config?.hint && <HintButton hint={question.o.config.hint} />}
                </Typography>
                <TextField
                    {...field}
                    id={"field-" + question.key}
                    type={isNumberType ? "number" : "text"}
                    error={fieldState.invalid}
                    variant="outlined"
                    fullWidth
                    slotProps={{
                        htmlInput: isNumberType ? {
                            step: getNumberStep(field.value, decimalPlaces),
                            min: 0,
                        } : undefined,
                    }}
                    onChange={field.onChange}
                    /** Replace the raw entry with the canonical rounded number on blur. */
                    onBlur={(event) => {
                        field.onBlur();

                        // Persist the corrected number in form state so every later surface receives it unchanged.
                        if (isNumberType) {
                            if (event.currentTarget.value !== "") {
                                const enteredValue = Number(event.currentTarget.value);
                                if (!Number.isNaN(enteredValue)) {
                                    const roundedValue = roundToDecimalPlaces(enteredValue, decimalPlaces);
                                    field.onChange(roundedValue);
                                }
                            }
                        }
                        // For text inputs: trim whitespace
                        else if (typeof field.value === "string") {
                            field.onChange(field.value.trim());
                        }
                    }}
                    // Spread the conditional textarea props here
                    {...textAreaProps}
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
        )}
    />
};
