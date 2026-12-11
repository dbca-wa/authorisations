# Unified Number Precision: Implementation Record (Root + Grid)

## Implementation Status

- Unified number precision support is implemented on the feature branch using `decimal_max_places`.
- This document records the completed implementation and its locked ownership rules.

The implementation normalises values at the frontend input boundary and preserves the stored value on downstream surfaces.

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
- The frontend applies and shows the rounded value on blur, before the form is saved.

5. Canonical answer storage
- Store numeric answers as JSON numeric `number` values.
- Do not store canonical numeric answers as fixed strings.

6. Sign policy
- Only non-negative numbers are allowed.
- `0` is valid.
- Negative values are invalid.

7. Rounding mode
- Use standard rounding.
- The frontend input boundary owns rounding; backend and display surfaces must not implement competing rounding logic.

8. Versioning/migrations
- Create new schema migrations for both:
  - `questionnaires`
  - `applications`

### Superseded approaches

- Commit `84e134b` introduced recursive rounding in `ApplicationSerialiser`. It was superseded because it created a second canonicalisation boundary; current serializer validation preserves submitted numeric values.
- Commit `625475c` introduced review/PDF display formatting. It was superseded because downstream surfaces must render the frontend-normalised value without re-rounding it.

---

## Naming (Locked)

- Type remains: `number`
- Config field: `decimal_max_places`

Apply in both places:
- Root question config: `question.config.decimal_max_places`
- Grid number column config: `column.decimal_max_places`

---

## Functional Target

One precision rule now applies end-to-end so `number` behaves consistently in:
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
- Reflects the rounded value in the frontend UI on blur.

2. Grid `number` column input
- Uses `decimal_max_places` from column config.
- Defaults to `0` when missing or null.
- Rejects negative numbers.
- Applies rounding to configured precision only when the entered value exceeds that precision.
- Reflects the rounded value in the frontend UI when editing ends.

3. Allowed precision
- `decimal_max_places` must be non-negative integer (0 or more), validated up to 10.

## B. Display behaviour

**Key principle: No padding anywhere.** Values display exactly as stored (after rounding).

1. Root and grid display
- Downstream surfaces display the stored canonical value without consulting `decimal_max_places`:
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
- Update answer normalisation so root/grid numeric values are rendered exactly as stored after frontend rounding.
- Keep non-numeric type handling unchanged.

## Frontend

1. `frontend/src/context/types/Questionnaire.ts`
- Add `decimal_max_places?: number | null` to:
  - `IQuestionConfig`
  - `IGridQuestionColumn`

2. `frontend/src/components/layout/form/FormActiveStep.tsx`
- Keep routing `number` to `TextInput`.

3. `frontend/src/components/inputs/text.tsx`
- Root `number` input handling now includes:
  - step derivation from `decimal_max_places`
  - non-negative enforcement
   - blur-based canonical rounding
  - no padding in display

4. `frontend/src/components/inputs/grid.tsx`
- Grid number column handling now includes:
  - source-state normalisation
  - custom edit component
- Commit the rounded value when the cell loses focus and show it without padding.
- Preserve behaviour for non-number column types.

5. `frontend/src/components/layout/form/FormReviewPage.tsx`
- Render root and grid number values exactly as stored, without applying precision formatting.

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
  - persisted application values (invalid negative values must not be accepted)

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

## Completed Implementation Sequence

1. Read the required architecture and development documentation.
2. Implemented backend schema/serializer changes and both schema migrations.
3. Aligned frontend numeric and schema-version types.
4. Implemented root input rounding in `TextInput`.
5. Implemented grid-cell rounding in `grid.tsx`.
6. Removed review and PDF precision formatting so both surfaces preserve the stored value.
7. Added backend schema, serializer, and PDF preservation tests.
8. Added frontend source-state and display-preservation tests.
9. Added root-input and grid E2E journeys.
10. Updated the changelog with the user-facing impact.
11. Ran full backend, frontend unit, integration, build, and E2E verification.

Final audit verification:
- `npm run lint` and `npm run build`: passed.
- Frontend unit suite: 421 tests passed.
- Frontend integration suite: 36 tests passed.
- Backend suite: 407 tests passed.
- Numeric decimal E2E suite: 2 tests passed.

---

## Implemented Test Coverage

Coverage now includes:

1. Backend serializer/schema tests
- validate `decimal_max_places` bounds (non-negative integer, max 10)
- validate default behaviour when omitted
- forward and rollback coverage for questionnaire schema version 2 in `backend/questionnaires/tests/test_schema_migration_0002.py`

2. Backend application/PDF tests
- raw preservation of canonical numeric values
- no-padding behaviour
- non-negative validation path where applicable

3. Frontend unit tests
- root number input precision and blur-rounding effect
- grid number edit and raw display behaviour
- review page raw-value display with no additional rounding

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
7. frontend shows the rounded effect on blur/row edit completion.
8. canonical answer storage remains JSON numeric `number`.
9. review page and PDF output display the canonical stored value without additional rounding or padding.
10. questionnaire and application schema migrations are implemented and tested.
11. full backend and frontend test suites pass.

---

## Maintenance Notes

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

The staged and unstaged changes on a development branch must be reported separately. AI agents must not commit or silently normalise the index without explicit project-owner instruction.

4. This handover is final:
- Do not re-open high-level design decisions unless blocked by technical impossibility.
