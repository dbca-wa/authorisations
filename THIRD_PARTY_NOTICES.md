# Third-Party Notices

This repository includes or depends on third-party software components.
This document records the primary direct dependencies used by the backend
and frontend applications, along with notable downstream licence signals
identified during the open source release review.

This file is informational and does not replace the licence terms of any
third-party component. Where a third-party licence imposes notice or
attribution obligations, those obligations continue to apply.

## Scope and maintenance

- Backend dependencies are managed in `backend/pyproject.toml` and installed in the Python environment.
- Frontend dependencies are managed in `frontend/package.json` and resolved via `frontend/package-lock.json`.
- The lists below focus on direct runtime dependencies because they are the clearest release boundary for this repository.
- Transitive dependency licences should continue to be reviewed during CI or release packaging.

## Backend direct dependencies

| Package | Version reviewed | Licence |
| --- | --- | --- |
| Django | 5.2.20 | BSD-3-Clause |
| psycopg | 3.3.11 | LGPL-3.0-only |
| django-vite | 3.2.0 | Apache-2.0 |
| whitenoise | 6.12.0 | MIT |
| gunicorn | 26.2.0 | MIT |
| django-environ | 0.14.0 | MIT |
| jsonschema | 4.26.0 | MIT |
| drf-jsonschema-serializer | 3.0.0 | BSD-3-Clause |
| django-jsonform | 2.23.2 | BSD-3-Clause |
| django-admin-tools | 0.9.4 | MIT |
| frozendict | 2.5.1 | LGPL-3.0-only |
| dbca-utils | 3.0.16 | Apache-2.0 |
| djangorestframework | 3.18.3 | BSD-3-Clause |
| pyfsig | 1.1.1 | MIT |
| django-storages | 1.14.6 | BSD-3-Clause |
| django-admin-sortable2 | 2.4 | MIT |
| requests | 2.34.2 | Apache-2.0 |
| idna | 3.22 | BSD-3-Clause |

### Backend compliance notes

- `psycopg` and `frozendict` are LGPL-3.0-only. This does not require the repository itself to be relicensed under LGPL, but downstream distribution must still comply with the LGPL terms applicable to those components.
- The remaining reviewed backend direct dependencies are permissive licences commonly used in government and enterprise software.

## Frontend direct dependencies

### Runtime dependencies (18 packages)
| Package | Version reviewed | Licence |
| --- | --- | --- |
| @emotion/react | 11.14.0 | MIT |
| @emotion/styled | 11.14.1 | MIT |
| @mui/icons-material | 9.6.0 | MIT |
| @mui/material | 9.6.0 | MIT |
| @mui/x-data-grid | 9.20.0 | MIT |
| @mui/x-date-pickers | 9.20.0 | MIT |
| @tailwindcss/vite | 4.3.5 | MIT |
| axios | 1.23.0 | MIT |
| canvas-confetti | 1.9.4 | ISC |
| dayjs | 1.11.23 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| react-dropzone | 20.2.3 | MIT |
| react-hook-form | 7.94.0 | MIT |
| react-router | 8.5.5 | MIT |
| tailwindcss | 4.3.5 | MIT |
| underscore | 1.13.9 | MIT |
| uuid | 14.0.3 | MIT |

### Development dependencies (26 packages)
| Package | Version reviewed | Licence |
| --- | --- | --- |
| @eslint/js | 10.0.1 | MIT |
| @iconify-json/flat-color-icons | 1.2.3 | MIT |
| @iconify-json/vscode-icons | 1.2.111 | MIT |
| @iconify/tailwind4 | 1.2.3 | MIT |
| @testing-library/dom | 10.4.0 | MIT |
| @testing-library/jest-dom | 8.0.0 | MIT |
| @testing-library/react | 16.3.3 | MIT |
| @testing-library/user-event | 14.6.15 | MIT |
| @types/canvas-confetti | 1.9.0 | MIT |
| @types/node | 26.6.12 | MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-dom | 19.3.0 | MIT |
| @types/underscore | 1.13.0 | MIT |
| @types/use-sync-external-store | 1.7.0 | MIT |
| @vitejs/plugin-react | 6.4.0 | MIT |
| @vitest/coverage-istanbul | 5.1.2 | MIT |
| eslint | 10.17.0 | MIT |
| eslint-plugin-react-hooks | 7.1.1 | MIT |
| eslint-plugin-react-refresh | 0.5.8 | MIT |
| globals | 17.15.1 | MIT |
| jsdom | 31.3.0 | MIT |
| msw | 3.0.13 | MIT |
| typescript | 6.0.3 | Apache-2.0 |
| typescript-eslint | 8.79.0 | BSD-2-Clause |
| vite | 8.4.6 | MIT |
| vitest | 5.1.2 | MIT |

### Frontend transitive licence notes

The reviewed frontend lockfile also contains notable transitive licences and attribution-style content licences, including:

- MPL-2.0 packages used by the frontend build toolchain, including `lightningcss`.
- BlueOak-1.0.0 packages such as `lru-cache`, `minimatch`, and `sax`.
- CC-BY-4.0 content in `caniuse-lite`.
- CC0-1.0 data packages including `mdn-data` and `type-fest` metadata bundles.

These do not change the repository licence, but they should remain part of release-time licence scanning and attribution review.

## Review basis

The entries above were derived from:

- `backend/pyproject.toml`
- `frontend/package.json`
- `frontend/package-lock.json`
- installed Python package metadata in the backend virtual environment at review time

If dependencies change, update this file in the same change set.