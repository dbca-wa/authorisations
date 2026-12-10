# Final Handover Draft: Unified Number Precision (Root + Grid)

## Session Context

- All earlier improvements from this chat have been implemented and merged into `uat`.
- The remaining feature is a new, larger change: unified number precision support using `decimal_max_places`.
- This document is the implementation handover for the next agent/session.

This handover is implementation-ready and intentionally removes open interpretation points.

---

## Locked Product Decisions

1. Numeric type model
- Keep a single type: `number`.
- Do not introduce a new `decimal` or `float` type.

2. Precision configuration
- Add `decimal_max_places` configuration for numeric questions and numeric grid columns.
- Default value: `0`.

3. Precision boundary
- Allowed range: non-negative integer (0 or more), validated up to 10 in the serialiser.
- Acts as a **maximum** precision boundary: values exceeding this precision are rounded using standard rounding rules; values within the boundary are stored and displayed as entered, without padding.

4. Overflow handling
- Always forgiving.
- If user enters more fraction digits than allowed, round to the configured `decimal_max_places`.
- The frontend must show the rounded effect immediately to the user.

5. Canonical answer storage
- Store numeric answers as JSON numeric `number` values.
- Do not store canonical numeric answers as fixed strings.

6. Sign policy
- Only non-negative numbers are allowed.
- `0` is valid.
- Negative values are invalid.

7. Rounding mode
- Use standard rounding.
- Keep logic simple and consistent across frontend and backend.

8. Versioning/migrations
- Create new schema migrations for both:
  - `questionnaires`
  - `applications`

---

## Naming (Locked)

- Type remains: `number`
- Config field: `decimal_max_places`

Apply in both places:
- Root question config: `question.config.decimal_max_places`
- Grid number column config: `column.decimal_max_places`

---

## Functional Target

Implement one precision rule end-to-end so `number` behaves consistently in:
1. Questionnaire schema and validation
2. Form inputs (root questions)
3. Grid editing and grid read display
4. Review page display
5. PDF generation display
6. Stored application answers

---

## Required Behaviour Specification

## A. Input and validation behaviour

1. Root `number` input
- Uses `decimal_max_places` from question config.
- Defaults to `0` when missing or null.
- Rejects negative numbers.
- Accepts integer and decimal user entry.
- Applies rounding to configured precision only when the entered value exceeds that precision.
- Reflects rounded value immediately in frontend UI.

2. Grid `number` column input
- Uses `decimal_max_places` from column config.
- Defaults to `0` when missing or null.
- Rejects negative numbers.
- Applies rounding to configured precision only when the entered value exceeds that precision.
- Reflects rounded value immediately in frontend UI while editing/after commit.

3. Allowed precision
- `decimal_max_places` must be non-negative integer (0 or more), validated up to 10.

## B. Display behaviour

**Key principle: No padding anywhere.** Values display exactly as stored (after rounding).

1. Root and grid display precision
- Display follows configured precision consistently across:
  - active form rendering where applicable
  - review page
  - PDF output
- No padding with trailing zeros is ever applied for display purposes.

2. Example outputs (actual stored and displayed values, not padded)
- If `decimal_max_places = 0` and user enters `5` -> stores and displays as `5` (not `5.0` or `5.00`)
- If `decimal_max_places = 2` and user enters `5.126` -> rounds to `5.13`, stores and displays as `5.13` (not `5.1300`)
- If `decimal_max_places = 2` and user enters `5` -> stores and displays as `5` (not `5.00`), because precision boundary was not exceeded
- If `decimal_max_places = 4` and user enters `1.2` -> stores and displays as `1.2` (not `1.2000`), because precision boundary was not exceeded
- If `decimal_max_places = 1` and user enters `2.55` -> rounds to `2.6`, stores and displays as `2.6`
- If `decimal_max_places = 0` and user enters `2.55` -> rounds to `3`, stores and displays as `3` (integer)

## C. Storage behaviour

- Persist numeric answers as JSON numbers.
- Do not convert canonical persisted values to strings.
- Do not apply padding to stored values.
- Continue existing null/empty semantics for unanswered values.

---

## Architecture Impact Map

## Backend

1. `backend/questionnaires/serialisers.py`
- Add `decimal_max_places` to `QuestionConfig`.
- Add `decimal_max_places` to `GridQuestionColumnSerialiser`.
- Enforce bounds: non-negative integer, up to 10 maximum.
- Keep type choices unchanged (`number` already exists).

2. `backend/questionnaires/schema.py`
- Serializer-driven schema includes new config fields after serializer update.

3. `backend/questionnaires/models.py`
- Maintain strict schema version validation.
- Update expected schema version according to new migration path.

4. `backend/questionnaires/schema_migrations/`
- Add new migration for questionnaire schema evolution.
- Ensure forward/backward migration paths are explicit.

5. `backend/applications/schema.py`
- Update numeric primitive compatibility to support JSON `number` where currently integer-only.
- Add migration for application schema evolution.

6. `backend/applications/models.py`
- Update answer normalisation/formatting to apply precision and standard rounding for root/grid number values in PDF context.
- Keep non-numeric type handling unchanged.

## Frontend

1. `frontend/src/context/types/Questionnaire.ts`
- Add `decimal_max_places?: number | null` to:
  - `IQuestionConfig`
  - `IGridQuestionColumn`

2. `frontend/src/components/layout/form/FormActiveStep.tsx`
- Keep routing `number` to `TextInput`.

3. `frontend/src/components/inputs/text.tsx`
- Implement precision-aware numeric handling for root `number` type:
  - step derivation from `decimal_max_places`
  - non-negative enforcement
  - immediate rounding reflection
  - no padding in display

4. `frontend/src/components/inputs/grid.tsx`
- Implement precision-aware behaviour for grid number columns using:
  - parser
  - formatter
  - custom edit component
- Ensure immediate rounded feedback (no padding).
- Preserve behaviour for non-number column types.

5. `frontend/src/components/layout/form/FormReviewPage.tsx`
- Format root and grid number values using configured precision (no padding).

---

## Precision and Step Rules

Given `p = decimal_max_places`:
- `p = 0` -> step `1`
- `p = 1` -> step `0.1`
- `p = 2` -> step `0.01`
- `p = 3` -> step `0.001`
- `p = 4` -> step `0.0001`

If `decimal_max_places` is missing/null, use `p = 0`.

If `decimal_max_places` is outside the allowed range (non-negative integer up to 10), serializer validation must fail.

---

## Non-Negative Constraint Rules

- Minimum allowed numeric value: `0`
- Any value `< 0` is invalid.
- Constraint applies to:
  - root number questions
  - grid number columns
  - review/PDF formatting assumptions (should never receive negative values after validation)

---

## Migration Requirements (Locked)

Create new schema migrations for both schema families.

1. Questionnaire schema migration
- Introduce `decimal_max_places` config fields in schema contract.
- Preserve compatibility for records without explicit `decimal_max_places` by defaulting to `0`.
- Ensure migration tests cover forward and backward behaviour.

2. Application answers schema migration
- Evolve numeric answer allowance from integer-only to include JSON number.
- Ensure old integer values remain valid.
- Ensure migration tests cover forward and backward behaviour.

---

## Implementation Sequence For Next Agent

1. Read required docs and this handover fully.
2. Implement backend schema/serializer changes including new migrations.
3. Implement frontend typing changes.
4. Implement root input behaviour in `TextInput`.
5. Implement grid precision behaviour in `grid.tsx`.
6. Implement review and PDF formatting parity (no padding).
7. Add/adjust backend unit tests.
8. Add/adjust frontend unit tests.
9. Add/adjust E2E tests where this behaviour is exercised.
10. Update changelog with concise user-facing impact.
11. Run full backend and frontend test suites.

---

## Test Coverage Expectations For Next Session

Minimum expected coverage additions:

1. Backend serializer/schema tests
- validate `decimal_max_places` bounds (non-negative integer, max 10)
- validate default behaviour when omitted

2. Backend application/PDF tests
- number formatting with each precision boundary
- rounding behaviour checks
- non-negative validation path where applicable

3. Frontend unit tests
- root number input precision and immediate rounding effect
- grid number edit/display parser/formatter behaviour
- review page precision display (no padding)

4. E2E tests
- at least one root number scenario and one grid number scenario validating user-visible rounded output (no padding)
- verify integer values (e.g., `42`) are stored and displayed as integers, not padded

---

## Acceptance Criteria

Feature is complete only when all conditions below are met:

1. `number` type supports precision through `decimal_max_places` in root and grid contexts.
2. `decimal_max_places` is validated as non-negative integer, up to 10 maximum.
3. negative values are rejected everywhere.
4. overflow fraction digits are rounded using standard rounding.
5. rounding only occurs when value exceeds the precision boundary (no padding anywhere).
6. integer values (e.g., `42`) remain integers in display and storage regardless of `decimal_max_places`.
7. frontend shows rounded effect immediately after entry/edit.
8. canonical answer storage remains JSON numeric `number`.
9. review page and PDF output match precision rules exactly (no padding).
10. questionnaire and application schema migrations are implemented and tested.
11. full backend and frontend test suites pass.

---

## Operational Notes For Next Agent

1. Required docs to read before coding:
- `docs/FEATURE-DEVELOPMENT.md`
- `docs/ARCHITECTURE.md`
- `docs/BACKEND-CONVENTIONS.md`
- `docs/FRONTEND-CONVENTIONS.md`
- this file

2. Command usage:
- Backend commands via `cd backend && poetry run ...`
- Frontend commands via `cd frontend && npm run ...`

3. Import rule:
- All imports must be at module level only.

4. This handover is final:
- Do not re-open high-level design decisions unless blocked by technical impossibility.

