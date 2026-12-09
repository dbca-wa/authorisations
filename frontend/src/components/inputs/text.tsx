import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

import { Controller } from "react-hook-form";
import { ERROR_MSG } from "../../context/Constants";
import { Question } from "../../context/types/Questionnaire";
import { roundToDecimalPlaces } from "../../context/Utils";
import { HintButton } from "../Common";


/**
 * Calculate the HTML5 step attribute value based on decimal_max_places.
 * 
 * For number inputs, the step attribute controls the increment/decrement
 * and helps browsers validate fractional digits. The step value is
 * 10^(-decimal_max_places).
 */
const getNumberStep = (decimalPlaces: number | null | undefined): string => {
    const dp = decimalPlaces ?? 0;
    if (dp < 0 || dp > 4) return "1";
    return Math.pow(10, -dp).toString();
};


export function TextInput({
    question,
}: {
    question: Readonly<Question>,
}) {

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
    const numberProps = isNumberType ? {
        step: getNumberStep(decimalPlaces),
        min: "0", // Non-negative constraint
    } : {};

    return <Controller
        name={question.key}
        // React controlled vs uncontrolled warning fix:
        // This registers the field with an empty string if no
        // value is provided in the form's defaultValues. This ensures the
        // submitted data contains an empty string instead of undefined.
        defaultValue=""
        rules={{
            required: question.o.is_required ? ERROR_MSG.required : false,
            // For number inputs, validate non-negative and apply precision
            validate: isNumberType ? (value: string | number) => {
                if (!value && value !== 0) return true; // Empty is allowed if not required
                const num = typeof value === "string" ? parseFloat(value) : value;
                if (isNaN(num)) return "Invalid number";
                if (num < 0) return "Number must be non-negative";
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
                    onBlur={() => {
                        field.onBlur();
                        
                        // For number inputs: apply rounding and show the rounded value
                        if (isNumberType && field.value) {
                            const num = parseFloat(field.value);
                            if (!isNaN(num)) {
                                const rounded = roundToDecimalPlaces(num, decimalPlaces);
                                field.onChange(rounded);
                            }
                        }
                        // For text inputs: trim whitespace
                        else if (typeof field.value === "string") {
                            field.onChange(field.value.trim());
                        }
                    }}
                    // Spread numeric-specific props for number inputs
                    {...numberProps}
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
}