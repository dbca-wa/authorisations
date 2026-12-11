import { styled } from "@mui/material/styles";
import type { AxiosError } from "axios";
import type { ReactElement } from "react";

// Simple browser-safe assert
export function assert(condition: boolean, message: string): void {
    if (import.meta.env.DEV && !condition) {
        throw new Error(message);
    }
}

export const getResponse = (status: number, statusText: string, message: string) => {
    return Response.json(
        { message: message },
        { status: status, statusText: statusText }
    )
};

export const handleApiError = (error: AxiosError) => {
    if (import.meta.env.DEV) {
        console.error('API Error:', error);
    }

    throw getResponse(
        error.status!, error.response!.statusText, error.message);
};


export const scrollToTop = () => {
    window.scrollTo(0, 0);
}

export const scrollToQuestion = ({
    stepIndex, sectionIndex = 0, questionIndex = 0,
}: {
    stepIndex: number;
    sectionIndex?: number;
    questionIndex?: number;
}) => {
    const elementId = `q-${stepIndex}.${sectionIndex}-${questionIndex}`;
    const element = document.getElementById(elementId) as HTMLElement;

    if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
    }
}

export const openNewTab = (url: string, name: string = "_blank") => {
    const newWindow = window.open(url, name, 'noopener');
    if (newWindow) {
        newWindow.opener = null;  // extra safety
        newWindow.focus();
    }
}

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Helper function to add a delay to a promise. Useful for simulating network latency in development.
 * Currently unused but retained for future testing scenarios.
 */
export const _withDelay = <T,>(promise: Promise<T>, seconds: number): Promise<T> => {
    return promise.then(result =>
        new Promise(resolve => setTimeout(() => resolve(result), seconds * 1000))
    );
};

export const VisuallyHiddenInput = styled('input')({
    clip: 'rect(0 0 0 0)',
    clipPath: 'inset(50%)',
    height: 1,
    overflow: 'hidden',
    position: 'absolute',
    bottom: 0,
    left: 0,
    whiteSpace: 'nowrap',
    width: 1,
    margin: '0!important',
});


/**
 * Helper to get file icon based on its extension.
 *
 * @param fileName
 * @returns icon name for the file type or a default icon if the type is not recognized
 */
export const getIconFromFilename = (filename: string): ReactElement => {
    const extension = filename.split('.').pop()?.toLowerCase();
    switch (extension) {
        case 'pdf':
            return <span className="iconify-color vscode-icons--file-type-pdf2"></span>;
        case 'doc':
        case 'docx':
            return <span className="iconify-color vscode-icons--file-type-word"></span>;
        case 'xls':
        case 'xlsx':
            return <span className="iconify-color vscode-icons--file-type-excel"></span>;
        case 'png':
        case 'jpg':
        case 'jpeg':
            return <span className="iconify-color flat-color-icons--image-file"></span>;
        // Default file icon for unrecognized types
        default:
            return <span className="iconify-color flat-color-icons--file"></span>;
    }
}

/**
 * Helper to format file size in bytes to human-readable format.
 *
 * @param bytes - File size in bytes
 * @returns Formatted string (e.g., "1.5 MB", "256 KB")
 */
export const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 B";

    const units = ["B", "KB", "MB", "GB"];
    const size = Math.abs(bytes);
    let unitIndex = 0;
    let value = size;

    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex++;
    }

    // Round to 1 decimal place for better readability
    const rounded = Math.round(value * 10) / 10;
    return `${rounded} ${units[unitIndex]}`;
}

/**
 * Round a numeric value to the configured decimal places.
 * Clamps the decimal places between 0 and 10 and applies round-half-up semantics.
 * Exponent shifting avoids binary floating-point distortion without pre-rounding
 * values below the intended half boundary.
 *
 * @param value - The number to round
 * @param decimalPlaces - The number of decimal places (null/undefined defaults to 0)
 * @returns The rounded value
 */
export const roundToDecimalPlaces = (value: number, decimalPlaces: number | null | undefined): number => {
    const dp = Math.max(0, Math.min(10, (decimalPlaces ?? 0)));
    if (!Number.isFinite(value)) return value;

    const [coefficient, exponent = "0"] = value.toString().split("e");
    const shifted = Number(`${coefficient}e${Number(exponent) + dp}`);
    if (!Number.isFinite(shifted)) return value;

    const rounded = Math.round(shifted);
    const [roundedCoefficient, roundedExponent = "0"] = rounded.toString().split("e");
    return Number(`${roundedCoefficient}e${Number(roundedExponent) - dp}`);
};

/**
 * Calculate the HTML5 step attribute value for number inputs based on current value and max precision.
 *
 * The step size adapts to the current value's precision and caps the precision at the configured maximum.
 *
 * @param currentValue - The current numeric value (can be null/0)
 * @param maxDecimalPlaces - Maximum allowed decimal places (capped at 10)
 * @returns Step value as a number suitable for HTML step attribute
 */
export const getNumberStep = (
    currentValue: number | string | null | undefined,
    maxDecimalPlaces: number | null | undefined
): number => {
    const maxDp = Math.max(0, Math.min(10, (maxDecimalPlaces ?? 0)));

    // If no current value, default to stepping by 1
    if (currentValue === null || currentValue === undefined || currentValue === '') {
        return 1;
    }

    const numValue = typeof currentValue === 'string' ? parseFloat(currentValue) : currentValue;

    // If parsing fails or value is 0, default to 1
    if (isNaN(numValue) || numValue === 0) {
        return 1;
    }

    // Detect decimal places in current value
    const valueStr = Math.abs(numValue).toString();
    const decimalIndex = valueStr.indexOf('.');

    if (decimalIndex === -1) {
        // Integer value - step by 1
        return 1;
    }

    // Calculate decimal places in the current value
    const decimalsInValue = valueStr.length - decimalIndex - 1;
    // Step size is 10^(-decimalsInValue), capped at max decimal places
    const stepDecimalPlaces = Math.min(decimalsInValue, maxDp);
    return Math.pow(10, -stepDecimalPlaces);
};
