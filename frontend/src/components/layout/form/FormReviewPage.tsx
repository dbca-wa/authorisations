import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import EditIcon from '@mui/icons-material/Edit';
import Button from "@mui/material/Button";
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import dayjs from "dayjs";
import React from "react";

import type { AxiosError } from 'axios';
import { computeDependentQuestionMap, computeDependentQuestionVisibilityMap } from '../../../context/DependentQuestions';
import { useFormContext } from "react-hook-form";
import { ApiManager } from '../../../context/ApiManager';
import { NOT_PROVIDED } from '../../../context/Constants';
import { useSnackbar } from '../../../context/Hooks';
import { TurnstileManager } from '../../../context/TurnstileManager';
import { fireConfettiEffect } from '../../../context/confettiEffect';
import { formatNumberWithoutPadding } from '../../../context/Utils';
import type { IAnswer, IApplicationAttachment, IFormAnswers, IGridAnswerRow } from "../../../context/types/Application";
import type { AsyncVoidAction } from "../../../context/types/Generic";
import { Question, type IFormSection, type IFormStep, type IGridQuestionColumn, type IQuestion, type IQuestionnaire } from "../../../context/types/Questionnaire";
import { FileAttachmentList } from '../../Common';
import { SubmissionModal } from './SubmissionModal';

const getStepPrefix = (stepIndex: number) => `${stepIndex + 1}.`;

/** Build section prefix (A), B), C), etc.) for section numbering in review display. */
const getSectionPrefix = (sectionIndex: number) => `${String.fromCharCode(65 + sectionIndex)})`;


export function FormReviewPage({
    userCanEdit,
    setUserCanEdit,
    questionnaire,
    attachments,
    applicationKey,
    handleSubmit,
}: {
    userCanEdit: boolean,
    setUserCanEdit: React.Dispatch<React.SetStateAction<boolean>>;
    questionnaire: IQuestionnaire;
    attachments: IApplicationAttachment[];
    applicationKey: string;
    handleSubmit: (nextStep: React.SetStateAction<number>) => AsyncVoidAction;
}) {
    const { getValues } = useFormContext<IFormAnswers>();
    const answers: IFormAnswers = getValues();

    const [hasConfirmed, setHasConfirmed] = React.useState<boolean>(false);
    const [turnstileLoading, setTurnstileLoading] = React.useState<boolean>(userCanEdit);
    const [turnstileError, setTurnstileError] = React.useState<string | null>(null);
    const [turnstileToken, setTurnstileToken] = React.useState<string | null>(null);
    const [submitInProgress, setSubmitInProgress] = React.useState<boolean>(false);
    const [submissionModalOpen, setSubmissionModalOpen] = React.useState<boolean>(!userCanEdit);
    const hasInitializedRef = React.useRef<boolean>(false);
    const turnstileContainerRef = React.useRef<HTMLDivElement | null>(null);

    const { showSnackbar } = useSnackbar();

    /**
     * Render the Turnstile widget once and rely on callbacks to unlock
     * final confirmation only after successful verification.
     */
    React.useEffect(() => {
        // Read-only review mode does not need Turnstile verification.
        if (!userCanEdit) {
            return;
        }

        // Prevent duplicate initialisation in React StrictMode development.
        if (hasInitializedRef.current) {
            return;
        }
        hasInitializedRef.current = true;

        const initialiseTurnstile = async () => {
            try {
                setTurnstileLoading(true);
                setTurnstileError(null);
                setTurnstileToken(null);

                const container = turnstileContainerRef.current;
                if (!container) {
                    setTurnstileError("Verification widget container not found.");
                    setTurnstileLoading(false);
                    return;
                }

                await TurnstileManager.render(container, {
                    onSuccess: (token: string) => {
                        setTurnstileToken(token);
                        setTurnstileError(null);
                        setTurnstileLoading(false);
                    },
                    onError: () => {
                        setTurnstileToken(null);
                        setTurnstileError("Verification failed. Please try again.");
                        setTurnstileLoading(false);
                    },
                    onExpire: () => {
                        setTurnstileToken(null);
                        setTurnstileLoading(true);
                    },
                });
            } catch (error) {
                setTurnstileError(
                    error instanceof Error ? error.message : "Verification widget failed to initialise.",
                );
                setTurnstileLoading(false);
            }
        };

        initialiseTurnstile();
    }, [userCanEdit]);

    const isTurnstileVerified = !userCanEdit || (!turnstileLoading && !turnstileError && !!turnstileToken);

    // Disable the submit button if any of the following conditions are true:
    // - the user has not confirmed the accuracy of their answers,
    // - the user cannot edit (read-only mode),
    // - Turnstile verification has not been completed successfully,
    // - or a submission is currently in progress.
    const submitButtonDisabled = !hasConfirmed || !userCanEdit || !isTurnstileVerified || submitInProgress;

    /**
     * The final submission handler for the review page. It checks for Turnstile verification and submits the application via the API.
     * Displays a success modal and triggers a confetti effect on successful submission.
     * @returns {Promise<void>} A promise that resolves when the submission process is complete.
     * @throws Will throw an error if the Turnstile verification fails or if the API submission fails.
     */
    const onFinalSubmit = async () => {
        if (userCanEdit && !turnstileToken) {
            showSnackbar("Please complete verification before submitting.", "error");
            return;
        }

        // Disable the submit button to prevent multiple submissions
        setSubmitInProgress(true);

        await ApiManager.submitApplication(applicationKey, turnstileToken || "")
            .then((resp) => {
                setUserCanEdit(false);
                setSubmissionModalOpen(true);
                fireConfettiEffect(5);
                return resp;
            })
            .catch((error: AxiosError) => {
                console.error('API Error:', error);
                const responseData = error.response?.data as {
                    turnstile_token?: string[];
                    status?: string[];
                } | undefined;
                const message = responseData?.turnstile_token?.[0] ?? responseData?.status?.[0] ?? error.message;
                showSnackbar(`Failed to submit: ${message}`, "error");
                return null;
            })
            .finally(() => {
                setSubmitInProgress(false);
            });
    };

    return (
        <div className="bg-gray-300 p-8 w-full min-w-3xl lg:w-3xl xl:w-4xl 2xl:w-6xl">
            <p className="mb-2 text-3xl font-bold">
                Review your answers
            </p>
            <p className="mb-8 leading-6 text-[#4b5563]">
                Please review your answers below. You can go back to make changes if needed.
            </p>
            <div className="space-y-6">
                {questionnaire.steps.map((step: IFormStep, stepIdx: number) => (
                    <section key={stepIdx} className="overflow-hidden border border-[#222] bg-white">
                        <div className="flex items-center justify-between bg-[#2d5a8c] px-3 py-2">
                            <h2 className="m-0 text-base font-bold text-white">
                                {getStepPrefix(stepIdx)} {step.title}
                            </h2>
                            {userCanEdit &&
                                <IconButton
                                    size="small"
                                    aria-label="edit step"
                                    onClick={handleSubmit(stepIdx)}
                                    className="text-white! disabled:text-gray-300!"
                                >
                                    <EditIcon fontSize="small" />
                                </IconButton>
                            }
                        </div>

                        <div className="space-y-3 p-3">
                            {step.sections.map((section: IFormSection, sectionIdx: number) => (
                                <SectionReview
                                    key={sectionIdx}
                                    stepIndex={stepIdx}
                                    sectionIndex={sectionIdx}
                                    section={section}
                                    stepAnswers={answers[stepIdx] || {}}
                                    attachments={attachments}
                                />
                            ))}
                        </div>
                    </section>
                ))}
            </div>

            <div className="mt-8 flex justify-center">
                <FormControl>
                    {userCanEdit && (
                        <div className="mb-3 flex flex-col items-center">
                            <div ref={turnstileContainerRef} />
                            {turnstileError && (
                                <Typography variant="body2" color="error" sx={{ mt: 1, textAlign: "center" }}>
                                    Verification failed: {turnstileError}
                                </Typography>
                            )}
                        </div>
                    )}
                    <FormControlLabel
                        control={<Checkbox checked={hasConfirmed || !userCanEdit} />}
                        disabled={!userCanEdit || !isTurnstileVerified}
                        onChange={(_event, checked) => isTurnstileVerified && setHasConfirmed(checked)}
                        label="I confirm that the information provided in this application is accurate and complete."
                    />
                </FormControl>
            </div>

            <div className="flex justify-center">
                <Button
                    variant="contained"
                    size="large"
                    color="success"
                    loadingPosition="start"
                    onClick={onFinalSubmit}
                    loading={submitInProgress}
                    disabled={submitButtonDisabled}
                    startIcon={<AssignmentTurnedInRoundedIcon />}
                >
                    Submit Application
                </Button>
            </div>

            <SubmissionModal
                open={submissionModalOpen}
                applicationKey={applicationKey}
                onClose={() => setSubmissionModalOpen(false)}
            />
        </div>
    );
}

/**
 * Render one review section while applying dependent-question visibility rules.
 */
const SectionReview = ({
    stepIndex,
    sectionIndex,
    section,
    stepAnswers,
    attachments,
}: {
    stepIndex: number;
    sectionIndex: number;
    section: IFormSection;
    stepAnswers: Record<string, IAnswer>;
    attachments: IApplicationAttachment[];
}) => {
    const dependentQuestionMap = computeDependentQuestionMap(
        section.questions,
        stepIndex,
        sectionIndex,
    );

    // Build a per-question answer map keyed by Question.key so shared visibility logic
    // can evaluate dependency chains with the same key format as the editor.
    const answerValuesByQuestionKey: Record<string, unknown> = {};
    section.questions.forEach((questionObj, questionIdx) => {
        const question = new Question(questionObj, {
            step: stepIndex,
            section: sectionIndex,
            question: questionIdx,
        });
        answerValuesByQuestionKey[question.key] = stepAnswers[`${sectionIndex}-${questionIdx}`];
    });

    const visibilityMap = computeDependentQuestionVisibilityMap({
        dependentQuestionMap,
        answerValuesByQuestionKey,
    });

    return (
        <div className="border border-[#222]">
            <div className="bg-[#e8f1f9] px-3 py-2">
                <h3 className="m-0 text-base font-bold text-[#111]">
                    {getSectionPrefix(sectionIndex)} {section.title}
                </h3>
            </div>

            <div className="space-y-0">
                {section.questions.map((qObj: IQuestion, questionIdx: number) => {
                    const question = new Question(qObj, {
                        step: stepIndex,
                        section: sectionIndex,
                        question: questionIdx,
                    });

                    // Hidden dependent questions must be omitted from review output entirely.
                    if (!(visibilityMap[question.key] ?? true)) {
                        return null;
                    }

                    const answer = stepAnswers[`${sectionIndex}-${questionIdx}`];
                    let displayAnswer: React.ReactNode;

                    switch (qObj.type) {
                        case "checkbox":
                            displayAnswer = displayCheckbox(answer);
                            break;
                        case "grid":
                            displayAnswer = displayGrid(qObj, answer);
                            break;
                        case "file":
                            displayAnswer = displayFiles(attachments.filter(atch => atch.question === question.key));
                            break;
                        case "date":
                            displayAnswer = displayDate(answer);
                            break;
                        case "number":
                            displayAnswer = displayNumber(answer, qObj.config?.decimal_max_places);
                            break;
                        case "select":
                        case "textarea":
                        case "text":
                            displayAnswer = displayString(answer);
                            break;
                        default:
                            console.warn(`Unsupported question type: ${qObj.type}`);
                            displayAnswer = <Typography color="text.disabled">N/A - unsupported type</Typography>;
                    }

                    return (
                        <div key={questionIdx} className="border-t border-[#222]">
                            <h4 className="m-0 bg-white px-3 py-2 text-[13px] font-bold text-[#173f82]">
                                {question.labelText}
                            </h4>
                            <div className="px-3 py-2 text-xs leading-[1.45]">{displayAnswer}</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};



/** Convert boolean value to human-readable display string with checkmark (✔ Yes) or cross (✗ No) symbol. */
const humaniseBoolean = (val: IAnswer): string => {
    return val === true ? "✔ Yes" : "✗ No";
}

/** Check if an answer value is considered empty (null, blank string, or empty array). */
const isEmptyAnswer = (answer: IAnswer | undefined) => {
    return (
        // answer === undefined ||
        answer === null ||
        (typeof answer === "string" && answer.trim() === "") ||
        (Array.isArray(answer) && answer.length === 0)
    );
}

/** Type guard to verify answer is a boolean value (for checkbox fields). */
const isCheckboxAnswer = (answer: IAnswer): answer is boolean => {
    return typeof answer === 'boolean';
};

/** Type guard to verify answer is an array of grid rows. */
const isGridAnswer = (answer: IAnswer): answer is IGridAnswerRow[] => {
    return Array.isArray(answer);
};

/** Type guard to verify answer is a string value. */
const isStringAnswer = (answer: IAnswer): answer is string => {
    return typeof answer === 'string';
};

/** Render checkbox answer with type guard and human-readable display (✔ Yes / ✗ No). */
const displayCheckbox = (answer: IAnswer) => {
    if (!isCheckboxAnswer(answer)) {
        console.warn(`Expected checkbox answer but got ${typeof answer}`, answer);
        return <Typography className="text-xs italic text-[#666]">N/A - invalid answer</Typography>;
    }
    return (
        <Typography component="span" className="text-sm font-medium text-[#111]">
            {humaniseBoolean(answer)}
        </Typography>
    );
};

/** Render grid answer as HTML table with rows/columns, applying type-specific formatting (date, checkbox, etc.) to each cell. */
const displayGrid = (question: IQuestion, answer: IAnswer) => {
    if (!isGridAnswer(answer)) {
        console.warn(`Expected grid answer but got ${typeof answer}`, answer);
        return <Typography className="text-xs italic text-[#666]">N/A - invalid answer</Typography>;
    }
    if (answer.length === 0) {
        return <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>;
    }

    return (
        <div className="mb-1 overflow-x-auto">
            <table className="w-full border border-[#444] border-collapse text-[11px]">
                <thead>
                    <tr>
                        {question.config?.grid_columns?.map((col: IGridQuestionColumn, colIdx: number) => (
                            <th key={colIdx} className="border border-[#777] bg-[#dbe4bf] px-2 py-1.5 text-left font-bold text-[#4f5f2f]">
                                {col.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {answer.map((row: IGridAnswerRow, rowIdx: number) => (
                        <tr key={rowIdx}>
                            {question.config?.grid_columns?.map((col: IGridQuestionColumn, colIdx: number) => {
                                const cellValue = row[col.label];
                                let displayValue: React.ReactNode;

                                if (col.type === "checkbox") {
                                    displayValue = humaniseBoolean(cellValue);
                                } else if (col.type === "date") {
                                    displayValue = displayDate(cellValue);
                                } else if (col.type === "number") {
                                    displayValue = displayNumber(cellValue, col.decimal_max_places);
                                } else if (cellValue === null || cellValue === undefined || (typeof cellValue === "string" && cellValue.trim() === "")) {
                                    displayValue = <span className="italic text-[#666]">{NOT_PROVIDED}</span>;
                                } else {
                                    displayValue = String(cellValue);
                                }

                                return (
                                    <td key={colIdx} className="align-top border border-[#777] px-2 py-1.5 whitespace-pre-wrap text-[#111]">
                                        {displayValue}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

/** Format date answer to human-readable format (D MMMM YYYY, e.g. "28 October 2025") using dayjs. */
const displayDate = (answer: IAnswer) => {
    if (!isStringAnswer(answer)) {
        console.warn(`Expected date answer but got ${typeof answer}`, answer);
        return <Typography className="text-xs italic text-[#666]">N/A - invalid answer</Typography>;
    }
    return isEmptyAnswer(answer)
        ? <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>
        : <Typography className="text-xs text-[#111]">{dayjs(answer).format('D MMMM YYYY')}</Typography>;
};

/** Format numeric answer with configured decimal places (0-10, validated up to 10). Handles both integer and decimal values. */
const displayNumber = (answer: IAnswer, decimalPlaces?: number | null) => {
    if (typeof answer === "string" && isEmptyAnswer(answer)) {
        return <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>;
    }

    try {
        let numValue: number | null = null;

        if (typeof answer === "string") {
            numValue = parseFloat(answer);
        } else if (typeof answer === "number") {
            numValue = answer;
        }

        if (numValue === null || isNaN(numValue)) {
            console.warn(`Could not parse number from answer: ${answer}`);
            return <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>;
        }

        const formatted = formatNumberWithoutPadding(numValue, decimalPlaces);
        return <Typography className="text-xs text-[#111]">{formatted}</Typography>;
    } catch (error) {
        console.warn(`Error formatting number answer: ${answer}`, error);
        return <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>;
    }
};

/** Format string answer (text, textarea, select) for display, handling empty values and preserving line breaks. */
const displayString = (answer: IAnswer) => {
    if (!isStringAnswer(answer)) {
        console.warn(`Expected string answer but got ${typeof answer}`, answer);
        return <Typography className="text-xs italic text-[#666]">N/A - invalid answer</Typography>;
    }
    return isEmptyAnswer(answer)
        ? <Typography className="text-xs italic text-[#666]">{NOT_PROVIDED}</Typography>
        : <Typography className="whitespace-pre-wrap text-xs text-[#111]">{String(answer)}</Typography>;
};

/** Render file attachment list using FileAttachmentList component, or display "(no file uploaded)" message if empty. */
const displayFiles = (attachments: IApplicationAttachment[]) => {
    return attachments.length > 0
        ? <FileAttachmentList attachments={attachments} canEdit={false} />
        : <Typography className="text-xs italic text-[#666]">(no file uploaded)</Typography>;
};