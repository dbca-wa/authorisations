# Architecture

This document describes the data model, terminology, and business logic behind the Authorisations system.

## Purpose and domain

This system supports DBCA authorisation workflows, including Animal Ethics and Section 40/45 style application pathways. The platform is designed for versioned, process-driven forms where applicants submit applications that are backed by a questionnaire definition. A single authorisation process can include multiple questionnaire types (for example: New Application, Renewal) and each questionnaire type can have multiple versions over time.

## Technical stack

### Backend
- Django 5.2, Django REST Framework, PostgreSQL
- Modular apps under `backend/`: `applications`, `questionnaires`, `processes`, `api`, `users`

### Frontend
- React + TypeScript + Vite + MUI + Tailwind
- Routing in `frontend/src/router.tsx`
- API access abstraction in `frontend/src/context/ApiManager.ts`

### Deployment/runtime
- Docker supported
- Backend startup orchestration in `backend/entrypoint.sh` (collectstatic, migrate, gunicorn)
- Kubernetes kustomize configuration under `kustomize/`

## Current canonical terminology

### AuthorisationProcess
- Parent domain object that groups related questionnaires under a business process
- Owns stable process identity via `slug` and display ordering via `sort_order`

### Questionnaire
- Versioned schema/content definition used to build application forms
- Belongs to one `AuthorisationProcess`
- Has a business `name` (questionnaire kind within the process), `version`, and `sort_order`

### Application
- User-owned submitted/draft record tied to one specific questionnaire version
- Exposes `process_sort_order` and `questionnaire_sort_order` to frontend via API response for hierarchical sorting of applications by type and questionnaire within that type

### ApplicationAttachment
- File metadata linked to an application, soft deletable

### Terminology migration notes
- Historical/legacy mental model treated questionnaire `slug` as top-level identity
- Current model treats process `slug` as process identity and questionnaire `id` as concrete questionnaire identity
- For stable evolution, prefer explicit questionnaire identity (`id`) in create/update flows where ambiguity exists

## Data relationships

### Core relationship graph
- One `AuthorisationProcess` has many `Questionnaire` records
- One `Questionnaire` belongs to exactly one `AuthorisationProcess`
- One `Questionnaire` can have many `Application` records
- One `Application` belongs to exactly one `Questionnaire` and one owner (`users.User`)
- One `Application` has many `ApplicationAttachment` records
- One `ApplicationAttachment` belongs to exactly one `Application`

### Key questionnaire invariants
- Questionnaire uniqueness/versioning invariant: Unique constraint includes `(process, name, version DESC expression)` by name `qnaire_unique_process_name_version_desc`
- Operational meaning: For each `(process, name)`, there may be multiple rows by version. "Latest" is determined by highest `version` for that pair

## Question structure and configuration

### Question data model

Questions are nested JSON structures within questionnaires: `questionnaire.document.steps[N].sections[M].questions[K]`

Each question has core properties:
- `label`: Display label shown to applicant
- `type`: Question type (text, textarea, number, checkbox, select, date, file, grid)
- `is_required`: Whether the question must have an answer
- `description`: Optional help text

### Configuration consolidation (schema v1)

As of schema version 1, type-specific configuration fields are consolidated into a single nested `config` object. This improves schema clarity by separating core metadata from type-specific settings.

**Configuration structure**:
```json
{
  "label": "Select your options",
  "type": "select",
  "is_required": true,
  "config": {
    "select_options": ["Option A", "Option B"],
    "grid_columns": [],
    "grid_max_rows": null,
    "dependent_step": null,
    "file_max_attachments": null,
    "hint": "Select one or more options that apply to your situation"
  }
}
```

**Config fields** (all optional):
- `select_options`: Array of strings for select/checkbox questions
- `grid_columns`: Array of column definitions for grid questions
- `grid_max_rows`: Maximum rows for grid questions (1-20)
- `dependent_step`: Walkback offset used to define dependent questions
- `file_max_attachments`: Maximum file attachments for file questions (1-20)
- `decimal_max_places`: Maximum decimal places for number questions. The frontend input component is the canonical transformation boundary: root and grid numeric inputs round overflowing values on blur and store the result as a JSON `number`. Review pages, read-only grids, and PDF rendering display that stored value without further precision formatting. Values already within the boundary are not padded. The allowed range is a non-negative integer up to 10, validated by the serialiser. For example, with `decimal_max_places: 2`, entering `2.445` stores `2.45`; entering `42` stores and displays `42`, not `42.00`. `null` or `0` indicates integer precision.
- `hint`: Optional contextual guidance text for the question (max 3000 characters, nullable, allows blank)

**Migration from v0 to v1**: Migration `0001_consolidate_question_config` transforms all existing questionnaires from flat structure (properties at question level) to nested structure (properties within `config` object). See [SCHEMA-MIGRATION-HANDBOOK.md](SCHEMA-MIGRATION-HANDBOOK.md#migration-0001-consolidate-question-config) for details.

### Dependent questions (`config.dependent_step`)

Dependent questions are conditional questions that appear only when an earlier question in the same section evaluates to a truthy answer.

#### How dependency is defined
- Dependency is declared with `config.dependent_step` on the dependent question.
- The value is a **walkback offset** from the current question index in the current section.
  - Example: a question at index `5` with `dependent_step: 2` depends on the question at index `3`.
- If the walkback target is out of bounds, the dependency is ignored and the question is treated as independent.

#### Visibility rules (canonical behaviour)
- A dependent question is visible only when:
  1. Its parent question is visible, and
  2. Its parent answer is truthy.
- Truthiness rules currently used by the form runtime:
  - `false`, `null`, and empty values are not truthy.
  - For strings, blank/whitespace-only values are not truthy.
  - The string `"no"` (case-insensitive) is treated as not truthy.
  - Non-empty string values other than `"no"` are treated as truthy.
- Dependency is transitive: if parent visibility fails at any level, all descendant dependent questions are hidden.

#### Validation semantics
- Required dependent questions (`is_required: true`) are only effectively required when visible.
- Hidden dependent questions must not block progression/submission.

#### Rendering contract across surfaces
- The active form step rendering is the source of truth for dependent-question visibility semantics.
- Review and PDF representations must apply the same visibility computation so hidden dependent questions are omitted rather than shown as `(Not provided)`.

## Business logic behind technical structure

### Why AuthorisationProcess exists
- Business users need a process-level grouping independent of questionnaire revisions
- Process metadata (name, description, image, sort order, slug) should remain stable while questionnaires evolve
- Process-level grouping improves applicant UX by presenting clear process categories before selecting questionnaire type

### Why Questionnaire is versioned
- Regulatory/business forms evolve over time and old applications must remain linked to the exact questionnaire version they were created from
- Version cloning in admin preserves immutable history while allowing updates to produce a new latest version
- Latest version selection is a read concern; historical version retention is a compliance/audit concern

### Why distinct latest selection is explicit
- Requirement: list one active/latest questionnaire per `(process, questionnaire name)`
- PostgreSQL `DISTINCT ON` semantics enforce strict alignment between `DISTINCT ON` columns and initial `ORDER BY` columns
- Therefore latest-selection ordering and final display ordering are often separate concerns and may require a two-step queryset pattern

### Why ordering is managed carefully
- `sort_order` on process and questionnaire encodes curated display sequence
- Third-party admin drag-and-drop integration (`django-admin-sortable2`) expects the primary sortable field to be a concrete local model attribute
- Relation traversals in model `Meta.ordering` (for example `process__sort_order`) may be valid in Django ORM, but can break plugin internals that do `getattr(obj, field_name)`

### Internal ID structure and purpose

The `internal_id` property generates a human-readable unique identifier for each application using the format:

```
{process_slug}-{questionnaire_code}-{application_id}[/{submission_year}-{submission_month}]
```

For example:
- Draft application: `s40-new-1234`
- Submitted application: `s40-new-1234/26-07`

**Components and rationale:**
- **process_slug**: Identifies the authorisation process (e.g. `s40`, `ae`) — ensures the ID immediately conveys the context
- **questionnaire_code**: Identifies the questionnaire type within the process (e.g. `new`, `renew`) — clarifies the application category
- **application_id**: The database primary key — guarantees uniqueness within the combination
- **submission_year-month suffix**: Only added when the application is submitted (has `submitted_at` timestamp) — provides temporal context and helps staff quickly understand when an application was submitted

**Usage and audience:**
- Designed for technical officers and administration staff who review applications
- Provides immediate context about the process, questionnaire type, and submission stage
- Used in communications, documents, and audit trails
- Self-explanatory without requiring database lookups
- The suffix distinguishes between draft (no suffix) and submitted (with suffix) applications at a glance

## Integration contracts

### Frontend <-> Backend
- REST API is the integration boundary
- CSRF header behaviour is configurable and can impact third-party components
- Process and questionnaire contracts must stay in sync when changing lookup semantics

### External dependencies
- PostgreSQL behaviour matters for DISTINCT and ORDER BY query design
- `django-admin-sortable2` used for admin ordering UX; plugin limitations should be accounted for in model/admin configuration

## PDF icon CSS build contract

### Why pdf-icons.css exists
- The application PDF renders file-type icons that must match frontend icon mapping logic
- Prince renders the PDF without relying on runtime HTTP fetches for this icon stylesheet
- A dedicated Vite entry builds a stable output file named `pdf-icons.css` so Django staticfiles can always find it by that exact name

### How it is generated
- Source entry is `frontend/src/pdf-icons.css`
- Vite includes a dedicated build input named `pdf-icons` and emits hash-free `pdf-icons.css`
- Tailwind v4 scans explicit sources declared in `pdf-icons.css`:
  - `backend/applications/models.py` (icon class mapping values)
  - `backend/templates/application-pdf-template.html` (base icon class usage)
- During PDF context building, backend code loads `pdf-icons.css` via Django staticfiles finder and inlines it into the template

### Docker build path requirement (Critical)
- `frontend/src/pdf-icons.css` uses relative `@source` paths that assume:
  - frontend source is available at `/tmp/frontend`
  - backend source is available at `/tmp/backend`
- Therefore Docker builds that run `npm run build` for frontend must copy both source trees into those temporary locations before the build step
- If either source path is missing, Tailwind cannot resolve icon class sources and the generated `pdf-icons.css` will be incomplete or incorrect

### Safe change checklist
- If moving directories or changing Docker stages, preserve the relative source relationship used by `pdf-icons.css`
- If adding new attachment file types, update `_EXTENSION_TO_ICON_CLASS` in `backend/applications/models.py` and rebuild frontend assets
- After build changes, verify that output contains `pdf-icons.css` and that generated PDFs still show correct file-type icons

---

**See [README.md](README.md) for the documentation index.**
