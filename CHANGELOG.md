# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries should be concise, single-sentence summaries without excessive technical detail. Focus on the user-facing impact rather than implementation details.

## [1.3.0] - Unreleased

**Requires JSON Schema Migration**

### Added

- **Decimal precision feature:** Added `decimal_max_places` configuration to numeric form fields so entered values are rounded once at the input boundary and remain consistent across forms, grid rows, review pages, and PDFs.

### Changed

- Updated backend and frontend dependencies, including the Vitest 5, jest-dom 8, and jsdom 31 testing toolchain, to keep the application on supported versions.

## [1.2.4] - 2026-11-04

### Changed

- **Session 5 (2026-11-03):** Backend upgraded psycopg 3.3.7, dbca-utils 3.0.16, and 9 transitive packages. Frontend upgraded 14 packages (MUI, axios, eslint, vite, tailwindcss, react-router, react-hook-form, and others). Deferred: Django 6.1.2, TypeScript 7.x, vitest 5.x.

## [1.2.3] - 2026-10-29

### Changed

- Changed grid textarea editing to an explicit dialog workflow so long-form answers can be edited comfortably without cramped in-row scrolling.
- Improved grid table styling with auto-scaling column widths and line break preservation in PDF and review page displays.
- Updated boolean answer display from checkbox glyphs (☑/☐) to checkmark/cross symbols (✔/✗) for clearer visual distinction and reduced confusion.
- Standardised date display format across PDF and review page to human-readable format (e.g. "28 October 2025") for both standalone date fields and dates within grid rows.
- Applied dependent-question visibility rules consistently to review and PDF outputs so hidden conditional questions are omitted instead of showing "(Not provided)".

## [1.2.2] - 2026-10-21

- **Backend security patch:** Updated certifi to 2026.10.19 (CA bundle fix for eMudhra/emSign incident) and 14 transitive dependencies. All 332 tests passing.
- **Frontend security patch:** Updated 22 packages and 32 transitive dependencies for certificate chain security. All 340 unit tests and 63 E2E tests passing.

## [1.2.1] - 2026-10-19

### Added

- Added "DRAFT" watermark to the PDF template, displayed as a diagonal overlay on every page of draft applications to clearly distinguish them from final submissions.
- Added application metadata information page to the PDF template, displaying questionnaire details, applicant information, and application lifecycle timestamps.

### Changed

- Enabled the "View attachments" and "Download PDF" buttons on application cards for all applications including drafts, allowing users to preview and download attachments as well as PDFs even before submission.
- Improved PostgreSQL development setup with Docker Compose for simplified local development configuration.
- Changed Kustomize HPA metric for CPU target from "Utilization" to "AverageValue" for more accurate scaling based on actual CPU usage.

## [1.2.0] - 2026-10-05

**Requires JSON Schema Migration**

### Added

- Added support for treating non-empty values other than "no" as truthy for follow-up question visibility, ensuring dependent questions appear correctly when a parent answer is "Yes" or similar values.
- Added schema migration framework providing safe, auditable updates to application form structures with automatic data transformation and full rollback capability, significantly reducing risk when evolving the system.
- Added maintenance mode feature enabling safe deployments and database migrations without displaying server errors to users. When enabled via `MAINTAINANCE_MODE=True`, all users see a friendly "Under Maintenance" page, API endpoints return 503 Service Unavailable, and file downloads are blocked.
- Added custom template for 404 error page to provide a user-friendly interface when users navigate to non-existent routes.
- Added AKS pod security admission compatibility updates to the shared deployment configuration, including a RuntimeDefault seccomp profile so the application remains compliant with the restricted security policy.
- Added smooth slide down/up animations for dependent (follow-up) questions in form sections, improving visual feedback when conditional questions appear or disappear based on parent question values.
- Added optional question hints feature enabling questionnaire creators to provide contextual guidance for each question via a small help icon that displays explanation text in a dialog, improving form clarity without cluttering the visual layout.

### Changed

- Changed the labels across all input types to be consistent in size and styling for improved visual coherence throughout forms.
- Reorganised questionnaire data structure by consolidating question configuration into a unified `config` object for improved clarity and easier future evolution.
- Upgraded the project Node.js runtime target from 22.x to 26.x in CI and development prerequisites, and updated frontend Node type definitions to `@types/node` 26.x for alignment.
- **Dependency upgrades:** Updated 21 backend packages (coverage, pygments, sqlparse, python-slugify, cryptography, azure-storage-blob, and others) and 29 frontend packages with major version migrations (react-router v7→v8, react-dropzone v15→v20, msw v2→v3, testing infrastructure including @testing-library/dom, jsdom, and react-hook-form v7.89.0). Required TypeScript return-type annotations in FormLayout.tsx async handlers for react-hook-form compatibility. Vitest upgraded to 4.1.11 (security patch fixing Path Traversal vulnerability in @vitest/mocker GHSA-82fw-gwwq-j7x9). Deferred v5 upgrade due to ecosystem type declaration incompatibility with @testing-library/jest-dom 7.0.1 - awaiting vitest 5.0.3+ or jest-dom 7.0.2+ compatibility fixes. All 700 tests passing (311 frontend unit, 326 backend unit/API, 63 E2E).

## [1.1.0] - 2026-08-13

**Requires DB Migration**

### Added

- Added discard and revert functionality allowing applicants to abandon draft applications by moving them to DISCARDED status, with the ability to restore them back to DRAFT for continued editing.
- Added tab-based filtering system for My Applications page enabling applicants to organise applications by status category (Active, Terminated, Finalised), improving visibility of application lifecycle stages.
- Added permanent links to questionnaire types on the new application page, enabling users to share and bookmark direct links to specific application types.
- Added a full privacy statement page with section-by-section expandable content and dedicated contact details. Also updated the "Collection Notice Disclaimer" that we request applicants to acknowledge and agree prior to creating new applications.
- Added a new favicon, replacing the default placeholder.
- Added comprehensive feature development guide ([FEATURE-DEVELOPMENT.md](docs/FEATURE-DEVELOPMENT.md)) consolidating all mandatory best practices, testing requirements, code quality standards, and common commands in a single reference document for AI agents and developers.
- Added new frontend as well as E2E tests for comprehensive coverage of "New application" page functionality.
- Added formal specification of application status workflow ([STATUS-WORKFLOW.md](docs/STATUS-WORKFLOW.md)) documenting all 13 state transitions, permissions, and business rules with comprehensive test coverage across backend API (19 tests), E2E (6 tests), and frontend (10 statuses verified).
- Added submission modal displayed after successful application submission and on page load for read-only applications, providing confirmation and options to download application PDF or exit the application.
- Added technical officers review page workflow actions enabling reviewers to claim applications for review, reset applications to draft for applicant revision, and proceed applications to assessment stage with confirmation dialogs for each action.
- Added audit logging for reviewer and assessor actions, recording every application status change with user, timestamp, and status transition details in an immutable audit log accessible through the Django admin interface for regulatory compliance and investigation purposes.
- Added file size tracking and display for application attachments, automatically capturing file sizes during upload and displaying human-readable sizes (B, KB, MB) in the frontend attachment list and admin interface.

### Changed

- Strengthened review queue access control: non-reviewers now receive 404 responses across frontend menu, route loader, and backend routes when attempting to access the review page.
- Renamed "Assessment" terminology to "Review" throughout the application, including API endpoints (/api/assessment → /api/review), menu navigation ("Assessment Queue" → "Review Queue"), and related components and fixtures, to align with domain conventions.
- Standardised on npm for all frontend package management across development, CI, testing, and production environments to ensure identical dependency versions and predictable builds.
- Disabled questionnaire tabs when only a single questionnaire to prevent user confusion from clicking non-functional tabs.
- Improved handling of missing files and file size display in PDF generation, showing placeholder images for missing attachments and displaying human-readable file sizes alongside filenames for all file types.
- **Dependency upgrades:** Updated 19 backend packages (Django 5.2.17, cryptography 50.0.0, djangorestframework 3.18.0, pytest-django 4.14.0) and 19 frontend packages (axios, eslint, globals, msw, typescript-eslint, and build tooling) with zero codebase modifications. Created [DEPENDENCY-UPGRADE.md](docs/DEPENDENCY-UPGRADE.md) documenting upgrade workflow and breaking-change analysis methodology.

### Fixed

- Fixed submit button allowing duplicate API submissions by adding loading indicator and disabled state during submission process.
- Fixed attachment file-type icons intermittently disappearing (especially Excel) across both draft form editing and reviewer attachment views, which previously caused blank file tiles due to a static asset processing issue in production mode.

### Removed

- Removed `ACTION_REQUIRED` status; applications now use concrete workflow states (DRAFT → SUBMITTED → UNDER_REVIEW → UNDER_ASSESSMENT → decision outcomes) with explicit transition rules and permission boundaries.

## 1.0.3 - 2026-07-16

### Fixed

- Fixed session cookie collision issue in Firefox by using a distinct, host-scoped session cookie name (`authorisations_sessionid`) to prevent interference from parent-domain cookies set by sibling DBCA applications.

### Changed

- Removed redundant CSRF cookie settings (CSRF_COOKIE_NAME, CSRF_COOKIE_SAMESITE, CSRF_COOKIE_SECURE) as the application uses session-based CSRF protection instead.

## 1.0.2 - 2026-07-14

### Added

- Added attachments dialog for technical officers to view and download application files directly from the assessment queue.
- Added reusable `LoadingState` component with animated spinner for consistent loading states across all main pages.
- Added Settings page placeholder with under-construction message for future implementation.
- Added comprehensive E2E tests for assessment page attachment dialog functionality.
- Added `owner_fullname` field to application API responses (combines User's first_name and last_name).
- Added "Application type" sort option to both My Applications and Assessment pages using hierarchical sort by process and questionnaire order.
- Added `process_sort_order` field to application API responses for frontend application type sorting without additional lookups.
- Added "Submitted: Newest" and "Submitted: Oldest" sort options for applications, conditionally visible only when applications have been submitted (with `submitted_at` values). Unsubmitted applications sort to the end in submitted-date sorts.
- Added helper utilities `hasSubmittedApplications()` and `getAvailableSortOptions()` for conditional sort option visibility based on application data state.
- Added parameter-driven defaults to `getInitialSortOrder()` allowing different default sorts per page: "Updated: Newest" for My Applications, "Submitted: Oldest" for Assessment queue.

### Changed

- Tweaked the content widths to be "responsive fixed" for wide screens.
- Updated all input component error messages for improved visibility and user feedback.
- Moved all input compenent descriptions below the field for consistency.
- Removed the "Actions" column name for the grid inputs for simplicity.
- Made attachment grid display more responsive and visually consistent across different resolutions.
- Renamed `owner` field to `owner_email` in application API endpoints (`/api/applications` and `/api/assessment`) for clarity.
- Redesigned assessment card to display applicant information (name, email with copy-to-clipboard, submission date) instead of application status progression.
- Renamed application sort options to be more explicit: `newest`→`created_newest`, `oldest`→`created_oldest`, `recently_updated`→`updated_newest`, `least_recently_updated`→`updated_oldest`.
- Made application sorting logic reusable across all application listing pages through extracted utilities and reusable components.
- Add strict type checking to frontend TypeScript codebase for improved type safety and maintainability.

### Fixed

- Fixed attachment listing permissions so reviewers can see attachments for applications in processes they are authorised to review (fixes access control bug).
- Fixed attachment renaming to trim leading and trailing whitespace from filenames backend and frontend.

## 1.0.1 - 2026-07-03

### Added

- Added this `CHANGELOG.md` file using Keep a Changelog structure.
- Added one sentence project definition / description.
- Added `process_name` field to questionnaire API responses for form editor display.
- Added reusable `ApplicationIdDisplay` component for internal ID display with copy-to-clipboard functionality.

### Changed

- Updated questionnaire admin behaviour so new questionnaire versions inherit `sort_order`.
- Prevented editing of older questionnaire versions in admin workflows.
- Changed the mouse cursor to pointer on the version string for easier discoverability.
- Reorganised and tidied up the documentation.
- Removed the old Dockerfile.
- Changed the page title to display "proces name" as well for form editor display.
- **Backend dependencies:** Updated 11 packages including dbca-utils (2.2.0 → 3.0.3), cryptography, django-environ, and related dependencies. Django major version upgrade (6.0) deferred for separate handling. All 99 tests passing.
- **Frontend dependencies:** Updated 23 packages across production and development, including MUI ecosystem (@mui/x-data-grid, @mui/x-date-pickers), axios, react-router (stayed on 7.x to avoid breaking changes), and build tooling. Both `bun.lock` and `package-lock.json` synchronised. All 89 tests passing.
- See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for complete updated dependency versions.

### Fixed

- Fixed UI behaviour to display `updated_at` instead of `created_at`.
- Fixed Prince XML licence filename handling and read-permission behaviour.
- Fixed test configuration to use the default staticfiles backend and resolved related test regressions.
- Fixed layout width inconsistencies; all drawers and form containers now scale responsively across different screen sizes (mobile, lg, xl breakpoints).
