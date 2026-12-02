# Schema Migration Plan

## Objective

Design and deliver a reusable, safe migration framework for both `Questionnaire.document` and `Application.document` that enables schema evolution in a controlled maintenance window. The framework follows Django's migration philosophy: code-based, transaction-backed, with deterministic rollback.

The framework prioritises:
- **data safety** — single transaction atomicity, strict validation before/after
- **operational clarity** — simple command interface, clear error messages
- **strict runtime behaviour** — reject old schema_version with actionable guidance
- **low implementation complexity** — no database state tracking, no backup columns
- **repeatability** — reusable migration pattern for future schema changes
- **safe codebase rollback** — migration files permanently stored in git history; code changes can be reverted independently of data transforms

**Implementation Strategy**: Phase framework implemented first for `questionnaires` module only. Once the framework is proven reliable and well-tested, the same patterns will be applied to `applications` module.

---

## Implementation Status: PHASES 1-9 COMPLETE ✅ | PHASES 10-11 PLANNED

**For `questionnaires` module (Phases 1-6 + Framework):**

| Phase | Status | Completion | Tests |
|-------|--------|-----------|-------|
| Phase 1: Version Tracking | ✅ COMPLETE | Schema version as Python constant | N/A |
| Phase 2: Runtime Validation | ✅ COMPLETE | API rejects old schema versions | 10/10 |
| Phase 3: Migration Infrastructure | ✅ COMPLETE | Loader, validator, and 0001_initial migration | 23/23 |
| Phase 4: Management Commands | ✅ COMPLETE | Migrate, rollback, status commands | 40/40 |
| Phase 5: Fixtures & Test Data | ✅ COMPLETE | Fixtures at current SCHEMA_VERSION | 109/109 |
| Phase 6: Integration Tests & Handbook | ✅ COMPLETE | Comprehensive handbook and migration framework implementation guidance finalised | 109/109 |
| **Phase 7: Internal Framework Extraction** | **✅ COMPLETE** | **Reusable `schema_migration_framework/` module with 5 core files** | **47/47 tests passing** |
| **Phase 8: Configurable Registry** | **✅ COMPLETE** | **Settings-based target registration for multi-target support** | **29/29 tests passing** |
| **Phase 9: Generic Management Commands** | **✅ COMPLETE** | **`--target` flag commands + base class + 13 tests for nested version_path** | **13/13 tests passing** |
| **Phase 10: Questionnaires → Generic Framework** | **✅ COMPLETE** | **Deleted app-specific code, recovered integration tests, generic framework configured** | **134/134 tests passing** |
| **Phase 11: Applications → Generic Framework** | ⏳ PLANNED | Create applications migrations folder, add SCHEMA_VERSION, configure via SCHEMA_MIGRATION_TARGETS | TBD |
| **Phase 12: Question Config Consolidation (Migration 0001)** | **✅ COMPLETE** | **Consolidated 5 config fields into nested `config` object. Schema v0→v1 migration with forward/backward transforms. All backend (316) + frontend (292) tests passing (608 total).** | **17/17 migration tests passing** |
| **Total Framework** | **✅ PHASES 1-10 + PHASE 12 COMPLETE** | **Generic commands with --target flag, full integration test suite, questionnaires configured, first schema evolution (0001) delivered** | **608/608 tests passing** |

**Documentation:**
- **[SCHEMA-MIGRATION-HANDBOOK.md](SCHEMA-MIGRATION-HANDBOOK.md)** — Comprehensive guide for developers and operators (how to create, execute, test, and rollback migrations)
- **[MIGRATION-FRAMEWORK-LIBRARY-PLAN.md](MIGRATION-FRAMEWORK-LIBRARY-PLAN.md)** — Strategic plan to externalize this framework as a reusable Django plugin (~20 hours)

**Phase 7 Completion Summary:**
- ✅ Extracted `backend/schema_migration_framework/` with 5 core modules (loader, pathing, validator, executor, registry)
- ✅ 47 unit tests for framework core, all passing
- ✅ Questionnaires app unchanged (129/129 tests still passing)
- ✅ Framework is generic, reusable, zero app dependencies
- ✅ Ready for Phase 8: Configurable registry via Django settings

**Phase 8 Completion Summary:**
- ✅ Implemented `registry.py` for settings-based target loading and validation
- ✅ Implemented `types.py` for MigrationTarget TypedDict configuration
- ✅ Implemented `apps.py` for Django AppConfig startup validation
- ✅ Enhanced `executor.py` with `get_target_model()`, `get_schema_version_from_document()`, `get_migrations_package_path()`
- ✅ Updated `__init__.py` public API exports
- ✅ 29 focused unit tests for registry, all passing
- ✅ No changes to questionnaires/applications (zero regression)
- ✅ Independent audit: APPROVED with zero critical issues
- ✅ Ready for Phase 9: Generic management commands with `--target` flag

**Phase 9 Completion Summary (VERIFIED COMPLETE):**
- ✅ Phase 9 implementation COMPLETE with all requirements verified
- ✅ **Generic Commands** (3 files, all tested and working):
  - `schema_status --target <key>` — Show current version and DB distribution
  - `schema_migrate --target <key> <migration_number> [--dry-run]` — Forward migration with idempotency
  - `schema_rollback --target <key> <migration_number> [--dry-run]` — Backward migration with safety checks
- ✅ **Base Class** for app-specific subclassing: `SchemaMigrationBaseCommand` with `target_key` attribute and `get_target_key()` method
- ✅ **Framework Enhancements**: Added `find_migration_by_output_version()` to loader.py with `ModuleType` return type hint
- ✅ **Critical Features Verified**:
  - Idempotency: "Already at version" checks prevent duplicate migrations
  - Mixed-version detection: Status command warns on inconsistent database state
  - Atomic transactions: `transaction.atomic()` wraps each migration
  - Nested version_path support: Dot notation traversal (e.g., "metadata.schema.version")
  - Clear error diagnostics: Per-record failure messages with context
- ✅ **Comprehensive Test Coverage**: 13/13 new Phase 9 tests passing
  - 6 tests: Nested version_path support (2-level, 3-level, 4-level, missing, type error, simple)
  - 4 tests: Command class structure and imports
  - 3 tests: Migration lookup functions
- ✅ **Protocol Compliance Verified**: Zero deferred imports, complete type hints, complete docstrings (independent audit approved)
- ✅ **Framework Status**: 89/89 framework tests passing, 218/218 total project tests passing
- ✅ **Exit Criteria Met**: Commands run successfully for any configured target; framework ready for Phase 10
- ✅ Ready for Phase 10: Apply to both questionnaires and applications modules

**Next phases (continuation in next session):**
- Phase 10: Migrate questionnaires to generic framework (delete app-specific code, keep migration files in questionnaires folder) - READY TO START
- Phase 11: Migrate applications to generic framework (create schema_migrations folder, add SCHEMA_VERSION, create 0001 migration) - DEFERRED

---

## Confirmed Decisions (Practical Production Implementation)

- **No backup columns**: Transactions provide atomicity. On failure, entire transaction rolls back. Previous schema definitions kept in git/codebase for emergency rollback.
- **Single source of truth**: Schema version tracked as Python constant `SCHEMA_VERSION` in schema module (no file I/O, simpler, no delivery concerns).
- **Single-version production code**: Only `get_questionnaire_schema()` and `get_answers_schema()` exist; always return current schema.
- **Migrations as code**: Transform functions (`migrate_forward()`, `migrate_backward()`) stored in migration files alongside schema definitions.
- **Migration execution**: Maintenance window + single transaction via management command. Operator activates `MAINTENANCE_MODE` for write blocking.
- **Runtime policy**: Strict current-version-only acceptance. Old data throws clear error directing to migration command.
- **Answer key contracts preserved**: `section-question` (application answers) and `step.section-question` (attachments) formats unchanged.
- **Hard-coded previous schema**: Each migration file's `previous_schema()` must return a hard-coded, frozen definition of what the schema was at that version. Never call `get_questionnaire_schema()` or import from current code. This ensures migrations remain valid even when the current schema evolves. Future migrations reference these frozen definitions to understand transformation paths.

---

## Schema Version as Python Constant

### **Implementation: SCHEMA_VERSION Constant**

- **Current implementation**: Schema version is a Python constant `SCHEMA_VERSION` in `backend/questionnaires/schema.py`
- **Why**: No file I/O required, no file delivery concerns, simpler to import and use, git history shows version changes
- **Location**: `backend/questionnaires/schema.py`:
  ```python
  SCHEMA_VERSION = 1  # Ordinal versioning
  ```
- **Usage**: Import directly:
  ```python
  from questionnaires.schema import SCHEMA_VERSION
  ```
- **Single source of truth**: Used by all management commands, runtime validation, tests, and operator queries

### Purpose

The constant serves as the **single source of truth** for current schema version:
- **Operators**: Query via `schema_status_questionnaire` to see current version and record distribution
- **Management commands**: Read constant to determine migration target and validation preconditions
- **Runtime validation**: API rejects documents with mismatched schema_version, directs to migration command
- **Test fixtures**: Use constant to create documents at current version (avoiding fixture version drift)
- **Git history**: Version changes appear as commits to constant value (auditable, reviewable)

---

## Scope & Safety Invariants

### In Scope

- Django-inspired migration framework (code-based, no state tracking)
- Version tracking via Python constant `SCHEMA_VERSION`
- Management commands: `schema_migrate_questionnaire N` (migrate to version N), `schema_rollback_questionnaire N` (rollback to version N), `schema_status_questionnaire` (show current state)
- Transformation pipeline with pre/post validation
- Strict runtime validation (API rejects old schema_version)
- Backward transforms (for safe data rollback)
- Test coverage and operator runbook
- Safe codebase rollback with permanent migration file history

### Out of Scope

- Automatic backup cleanup
- Long-lived dual-version runtime support
- Answer key format redesign
- Admin clone-on-edit changes
- Database migration state tracking table

### Safety Invariants (Must Always Hold)

1. Documents remain structurally valid against target schema after transformation
2. Answer key contracts unchanged: `section-question` (app answers), `step.section-question` (attachments)
3. Runtime strictly rejects `schema_version ≠ current_version`
4. Rollback via transaction rollback + backward transform restores exact original state

---

## Architecture

### 1. Schema Version Tracking

**What exists**:
- `backend/questionnaires/schema.py` — `SCHEMA_VERSION` Python constant and `get_questionnaire_schema()` function
- `backend/applications/schema.py` — `get_answers_schema()` returns current schema
- Management commands use code-level `SCHEMA_VERSION` to determine migration targets

### 2. Migration File Structure

Each migration file contains four required functions (no SCHEMA_VERSION constant):

```python
"""Migration: Brief description of what changes.

The schema version is automatically derived from the migration filename:
- 0001_initial.py → version 1
- 0002_add_fields.py → version 2
- etc.
"""

def previous_schema():
    """Return hard-coded snapshot of previous schema version definition.
    
    CRITICAL: This must be a frozen hard-coded dict snapshot, never a dynamic lookup.
    This ensures migrations remain valid as the current schema evolves.
    """
    return {
        # ... version N-1 schema ...
    }

def target_schema():
    """Return hard-coded snapshot of target schema version definition.
    
    CRITICAL: This must be a frozen hard-coded dict snapshot, never a dynamic lookup.
    """
    return {
        # ... version N schema (where N is derived from filename) ...
    }

def migrate_forward(doc: dict) -> dict:
    """Transform document from previous version to this migration's version.
    
    Precondition: Called only after management command validates version match.
    Applied when migrating forward.
    
    Version number is automatically derived from migration filename.
    """
    pass

def migrate_backward(doc: dict) -> dict:
    """Revert document from this migration's version to previous version.
    
    Precondition: Called only after management command validates version match.
    Applied when rolling back.
    """
    pass
```

**Example**: `backend/questionnaires/schema_migrations/0001_initial.py` (versioning baseline transition)

**Migration 0000: Calendar → Ordinal Bridge**:

Before ordinal migrations can operate, legacy calendar-based versions (`"2025.07-1"` as strings) must be converted to the baseline integer format (0). The framework migration 0000 provides this conversion as a validated, transactional bridge:

```bash
# Migrate from calendar version to ordinal versioning
cd backend && poetry run python manage.py schema_migrate --target questionnaires 0001
# Execution sequence: 0000 (calendar "2025.07-1" → integer 0), then 0001 (0 → 1)
# Output: Successfully migrated 97 records to version 1
```

**Migration 0000 is forward-only**:
- **Forward**: Transforms calendar string version (e.g., `"2025.07-1"`) → integer 0
- **Backward**: NOT IMPLEMENTED — Calendar versions are pre-migration baseline states, not outputs of the versioning system. Once at ordinal versioning (v0+), you cannot rollback to calendar strings.

**Important design principle**: Calendar versions represent data that predates the framework. They are INPUT to migrations, never OUTPUT. The framework transforms FROM calendar versions INTO ordinal versioning, with no path back to calendar format.

**Why no bidirectional 0000**:
- Ordinal versions (0, 1, 2, ...) are the canonical state within the framework
- Calendar versions ("2025.07-1", "2025.09-1") are legacy external formats
- Once migrated to ordinal, data is managed through ordinal versioning
- Rollback from ordinal versions follows the standard path (e.g., v1 → v0) via their respective migrations

This eliminates the need for the temporary `schema_zero` command. Migration 0000 provides safe, validated, transactional conversion from calendar to ordinal versioning.

---

## Migration Semantic Contract: from_version: int | None

### Framework's Version Representation

The framework internally represents the current document version using `from_version: int | None`:

- **`None` (legacy/unversioned)**: Document has no `schema_version` field
  - Precondition: Document is completely unversioned (pre-framework state)
  - Action: Framework includes migration 0000 (bootstrap) to add `schema_version = 0`
  - Example: Legacy documents imported from external systems without versioning

- **`0` (explicit v0)**: Document has `schema_version = 0` field
  - Precondition: Migration 0000 has already been applied (document is bootstrapped)
  - Action: Framework skips migration 0000 (already applied) and applies migrations 0001+
  - Example: Documents after first schema migration bootstrap

- **`1+` (explicit v1 or higher)**: Document has `schema_version = 1`, `2`, `3`, etc.
  - Precondition: Migration 000X has already been applied (document versioned)
  - Action: Framework skips already-applied migrations and applies only new ones
  - Example: Documents after multiple schema migrations

### Why This Distinction Matters

The `None` vs `0` distinction is **critical** for correct migration execution:

**Without this distinction** (old behavior):
- Both legacy documents (no field) and v0 documents (field = 0) would pass `from_version = 0`
- Framework loses track of whether 0000 was already applied
- Result: v0 documents get 0000 re-applied, causing errors

**With this distinction** (current behavior):
- Legacy documents pass `from_version = None` → 0000 included
- v0 documents pass `from_version = 0` → 0000 skipped
- Result: Correct migration path for both cases

### Implementation in Database Queries

The management command's `_get_db_version()` function returns `int | None`:

```python
def _get_db_version():
    """Extract current schema version from database records.
    
    Returns:
        int: Version if all records have schema_version field
        None: If records lack schema_version field (legacy/unversioned)
        Raises RuntimeError: If records have mixed versions
    """
    records = Model.objects.all().values('document')
    
    # No records yet (empty database, legacy state)
    if not records:
        return None
    
    # Collect versions from all records
    versions = [doc.get('schema_version') for doc in records]
    
    # All None → Legacy/unversioned state
    if all(v is None for v in versions):
        return None
    
    # Mixed versions → Error (migration failure indicator)
    if None in versions and any(v is not None for v in versions):
        raise RuntimeError("Mixed schema versions detected")
    
    # All same integer → Explicit version
    if len(set(versions)) == 1:
        return versions[0]
```

---

## Strict Version-to-Migration Matching Rule

**Critical requirement**: Each database version must have an exact corresponding migration file.

### The Matching Requirement

The `find_migrations_to_apply()` function requires a **strict match** between:
- **Current database schema_version** (integer, None for legacy, or non-ordinal value)
- **Available migration number** that produces that version

**Mapping**:
- Database at None (legacy) → requires migration "0000" (bootstrap to v0)
- Database at v0 → requires migration "0000" (already applied, skip it) or later migrations
- Database at v1 → requires migration "0001" (`migration_number_to_version("0001") == 1`)
- Database at v2 → requires migration "0002" (`migration_number_to_version("0002") == 2`)
- Database at v6 → requires migration "0006" (`migration_number_to_version("0006") == 6`)

**Non-ordinal versions** (calendar strings, dates, etc.) automatically map to "0000".

### Why Strict Matching?

This design prevents ambiguous migration states:
- **No gaps allowed**: If database is at v2 but only migrations 0001, 0003, 0004 exist, migration fails (missing 0002)
- **Starting point must exist**: Cannot migrate from v0 without migration 0000, from v3 without migration 0003, etc.
- **Deterministic execution**: Each migration file knows its input version (derived from matching with database version) and output version (derived from filename)

### Each Migration Sets Its Own Version

Each migration file is responsible for setting the document schema_version to match its target:

```python
# Migration 0000_bridge.py
def migrate_forward(doc: dict) -> dict:
    """Transform any non-ordinal version → integer 0."""
    doc = deepcopy(doc)
    doc["schema_version"] = 0  # 0000 sets v0
    return doc

# Migration 0001_initial.py
def migrate_forward(doc: dict) -> dict:
    """Transform: version 0 → version 1."""
    doc = deepcopy(doc)
    # ... transformation logic ...
    doc["schema_version"] = 1  # 0001 sets v1
    return doc

# Migration 0002_consolidate.py
def migrate_forward(doc: dict) -> dict:
    """Transform: version 1 → version 2."""
    doc = deepcopy(doc)
    # ... transformation logic ...
    doc["schema_version"] = 2  # 0002 sets v2
    return doc
```

### Error Scenarios

**Scenario 1: Missing migration 0000 (database at v0)**
```
$ python manage.py schema_migrate --target questionnaires 0003

CommandError: Cannot determine migration path:
  Cannot find migration for current version 0. 
  Available migrations: 0001, 0002, 0003
  
Resolution: Create migration 0000 (baseline identity or bridge from non-ordinal versions)
```

**Scenario 2: Missing migration in chain (database at v2, no 0002)**
```
$ python manage.py schema_migrate --target questionnaires 0004

CommandError: Cannot determine migration path:
  Cannot find migration for current version 2.
  Available migrations: 0001, 0003, 0004
  
Resolution: Create migration 0002 (fills the gap in the migration sequence)
```

**Scenario 3: Gap in forward migration path (database at v1, target v4, missing 0002)**
```
$ python manage.py schema_migrate --target questionnaires 0004

Execution:
  1. Find starting migration for v1: 0001 ✓
  2. Build path: 0001 → 0002 → 0003 → 0004
  3. Attempt to load 0002: NOT FOUND ✗
  
CommandError: Migration 0002 not found

Resolution: Ensure all migrations in path exist before targeting higher versions
```

---

**Migration 0001 implementation** (after 0000 bridge has converted records):

```python
"""Migration 0001: Versioning baseline transition (0 → 1).

Transforms questionnaires from baseline version 0 (integer) to ordinal versioning
(version 1). Establishes version 1 as the anchor point for all future schema changes.

Note: Migration 0000 converts legacy calendar versions ('2025.07-1' strings) to 
version 0 (integer) before this migration runs. The schema_migrate command chains 
them automatically. Idempotency: running the same migration twice is a safe no-op.
"""

from copy import deepcopy


def previous_schema():
    """Hard-coded snapshot of schema at version 0 (baseline after schema_zero conversion)."""
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
            "schema_version": {"type": "integer", "default": 0},
            "steps": {"type": "array", "items": {"$ref": "#/$defs/step"}}
        },
        "$defs": {
            # ... exact structure after schema_zero converted calendar → integer 0
        }
    }


def target_schema():
    """Hard-coded snapshot of schema at version 1."""
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
            "schema_version": {"type": "integer", "default": 1},
            "steps": {"type": "array", "items": {"$ref": "#/$defs/step"}}
        },
        "$defs": {
            # ... exact structure at version 1
        }
    }


def migrate_forward(doc: dict) -> dict:
    """Transform: baseline version (0) → ordinal versioning (1).
    
    Precondition: This function is called only when document.schema_version == 0.
    The management command verifies this before calling migrate_forward().
    """
    if doc.get("schema_version") != 0:
        raise TypeError(
            f"Expected schema_version 0, got {doc.get('schema_version')}"
        )
    
    doc = deepcopy(doc)
    doc["schema_version"] = 1
    return doc


def migrate_backward(doc: dict) -> dict:
    """Transform: ordinal versioning (1) → baseline version (0).
    
    Rollback support: restores documents to pre-migration state.
    """
    if doc.get("schema_version") != 1:
        raise TypeError(
            f"Expected schema_version 1, got {doc.get('schema_version')}"
        )
    
    doc = deepcopy(doc)
    doc["schema_version"] = 0
    return doc
```

**Example**: `backend/questionnaires/schema_migrations/0002_extra_attributes_consolidation.py` (version 2 migration)

```python
"""Migration 0002: Consolidate question extra_* fields into extra_attributes object.

Automatically version 2 (derived from filename 0002).
No SCHEMA_VERSION constant needed.

Transforms flat extra fields (select_options, grid_columns, etc.) into a consolidated
extra_attributes object. Reduces schema verbosity and improves structure.

Idempotency: The management command checks DB version before running.
Second run with same migration is a no-op if already at target.
"""

from copy import deepcopy

def previous_schema():
    """Hard-coded snapshot of schema at version 1 (old flat structure).
    
    This is frozen: do NOT call get_questionnaire_schema().
    """
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
            "schema_version": {"type": "integer", "default": 1},
            "steps": {"type": "array", "items": {"$ref": "#/$defs/step"}},
        },
        "$defs": {
            # ... exact structure as it existed at version 1
        }
    }

def target_schema():
    """Hard-coded snapshot of schema at version 2 (consolidated structure).
    
    This is frozen: do NOT call get_questionnaire_schema().
    """
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
            "schema_version": {"type": "string", "default": "2"},
            "steps": {"type": "array", "items": {"$ref": "#/$defs/step"}},
        },
        "$defs": {
            # ... exact structure as it existed at version 2
        }
    }

def migrate_forward(doc: dict) -> dict:
    """Transform: flat extra_* fields → extra_attributes object (1 → 2).
    
    Precondition: This function is called only when document.schema_version == "1".
    The management command verifies this before calling migrate_forward().
    """
    if doc.get("schema_version") != "1":
        raise ValueError(
            f"Expected schema_version 1, got {doc.get('schema_version')}"
        )
    
    doc = deepcopy(doc)
    doc["schema_version"] = "2"
    
    # Transform each question in each section of each step
    for step in doc.get("steps", []):
        for section in step.get("sections", []):
            for question in section.get("questions", []):
                # Extract flat extra_* fields
                extra_attrs = {}
                for field in [
                    "select_options",
                    "grid_columns",
                    "grid_max_rows",
                    "dependent_step",
                    "file_max_attachments",
                ]:
                    if field in question:
                        extra_attrs[field] = question.pop(field)
                
                # Add consolidated object only if any attributes exist
                if extra_attrs:
                    question["extra_attributes"] = extra_attrs
    
    return doc

def migrate_backward(doc: dict) -> dict:
    """Transform: extra_attributes object → flat extra_* fields (2 → 1).
    
    Rollback support: restores documents to pre-migration state.
    """
    if doc.get("schema_version") != "2":
        raise ValueError(
            f"Expected schema_version 2, got {doc.get('schema_version')}"
        )
    
    doc = deepcopy(doc)
    doc["schema_version"] = "1"
    
    # Expand extra_attributes back to flat fields
    for step in doc.get("steps", []):
        for section in step.get("sections", []):
            for question in section.get("questions", []):
                extra_attrs = question.pop("extra_attributes", {})
                if extra_attrs:
                    question.update(extra_attrs)
    
    return doc
```

### 3. Migration Loader & Path Resolution

**File**: `backend/questionnaires/schema_migrations_loader.py`

Discovers and imports migration files; resolves transformation chains:

```python
"""Load migration files and resolve transformation paths."""

def get_migration(version: str):
    """Load and return migration module for version."""
    # Dynamically import schema_migrations.00XX_*.py by SCHEMA_VERSION
    pass

def list_migrations() -> list[str]:
    """Return all available migration versions in order."""
    # Scan schema_migrations/ directory, extract SCHEMA_VERSION from each
    pass

def find_path(from_version: str, to_version: str) -> list[str]:
    """Find transformation path between versions."""
    # Example: find_path("0", "1") → ["0", "1"]
    # Example: find_path("1", "0") → ["1", "0"]
    pass
```

### 4. Migration Validation Utility

**File**: `backend/questionnaires/schema_migration_utils.py`

Validates transforms before applying:

```python
"""Validate schema transforms."""

def validate_transform(
    doc: dict,
    from_version: str,
    to_version: str,
    from_schema: dict,
    to_schema: dict,
) -> tuple[bool, list[str]]:
    """
    Validate that transform produces valid output.
    
    Args:
        doc: The document to validate
        from_version: Source version string
        to_version: Target version string
        from_schema: Frozen schema dict from migration (what version from_version had)
        to_schema: Frozen schema dict from migration (what version to_version has)
    
    Returns: (is_valid: bool, errors: list[str])
    
    CRITICAL: Schemas must be passed as parameters (from migration files),
    never looked up from current get_questionnaire_schema(). This ensures
    migrations validate against the SAME schema forever, even when the
    current schema evolves in future migrations.
    """
    # Validate against passed schemas, not current code
    pass
```

### 4a. Frozen Schema Design (Critical Pattern)

**Problem**: If migration validation uses `get_questionnaire_schema()`, tests break when the schema evolves:
- Today: version "1" requires `"steps": {minItems: 1}`
- Tomorrow: version "2" makes steps optional
- Old test: `validate_transform(v1_doc, "1", "2")` uses version 2 schema, suddenly passes/fails incorrectly
- Result: Future developers can't trust migration tests

**Solution: Frozen Schemas in Migration Files**

Each migration file must define **both** previous and target schemas as hard-coded snapshots:

```python
# backend/questionnaires/schema_migrations/0001_initial.py

def previous_schema():
    """Hard-coded snapshot of schema at version 0 (baseline after schema_zero conversion)."""
    return {
        "$id": "...",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "properties": {...},
        # ... exact structure as it existed at version 0
    }

def target_schema():
    """Hard-coded snapshot of schema at version 1."""
    # For 0001_initial.py, versions are identical (only version field changes)
    return previous_schema()
```

**Why hard-coded, not dynamic?**
- Migrations are permanent once deployed
- Schema will evolve in future migrations
- `get_questionnaire_schema()` will return the latest schema (not historical)
- Tests must validate forever against what the schema WAS, not what it is NOW
- Git history preserves these snapshots for audit and emergency rollback

**Validation Pattern**:
```python
from schema_migrations import schema_migrations_loader

migration = schema_migrations_loader.get_migration("0001")
is_valid, errors = validate_transform(
    doc,
    "schema_version": 0,
    "1",
    migration.previous_schema(),  # Pass frozen schema, don't look it up
    migration.target_schema(),
)
```

### 5. Management Command Interface

**Files**:
- `backend/questionnaires/management/commands/schema_migrate_questionnaire.py` — Migrate questionnaires forward
- `backend/questionnaires/management/commands/schema_rollback_questionnaire.py` — Rollback questionnaires to previous version
- `backend/questionnaires/management/commands/schema_status_questionnaire.py` — Show current version and distribution
- Same three commands for applications (with `schema_migrate_application`, `schema_rollback_application`, `schema_status_application`)

**Command syntax** (following Django's `migrate` command pattern):

```bash
# Show current version and record distribution
cd backend && poetry run python manage.py schema_status_questionnaire
# Output:
# Current schema version: 1
#   1: 147 questionnaires
# Available migrations: 0001 (you are here), 0002, 0003

# Dry run: test transform to specific migration number, no writes
cd backend && poetry run python manage.py schema_migrate_questionnaire 0002 --dry-run
# Output:
# Found 147 questionnaires at version 1
# DRY RUN: Would migrate to schema version 2...
# Would transform 147/147 successfully

# Actually migrate to specific migration number
cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
# Output:
# Found 147 questionnaires at version "1"
# Migrating to schema version "2"...
# ✓ Migrated 147/147 questionnaires. Updated SCHEMA_VERSION to "2"

# Rollback to previous migration (backward)
cd backend && poetry run python manage.py schema_rollback_questionnaire 0001
# Output:
# Found 147 questionnaires at version "2"
# Rolling back to schema version "1"...
# ✓ Rolled back 147/147 questionnaires. Updated SCHEMA_VERSION to "1"
```

**Command argument semantics**:
- Argument is migration **number** (e.g., `0002`), not version string
- Loader resolves number → finds migration file → reads SCHEMA_VERSION from file
- Forward direction: current version → target version (all migrations between applied in order)
- Backward direction: current version → target version (all migrations between reversed in order)

---

## Implementation Phases (Detailed & Actionable)

### Phase 1: Schema Version Tracking (~2 hours) ✅ COMPLETED

**Implementation Status**: Phase 1 is complete for `questionnaires` module.

**What was done**:

1. ✅ Added `SCHEMA_VERSION` Python constant to `backend/questionnaires/schema.py` using ordinal format:
   ```python
   # Current version of the schema (ordinal: 1, 2, 3, ...)
   # Previous versions are maintained in schema_migrations/ directory for reference
   SCHEMA_VERSION = 1
   ```

2. ✅ Created migration directories structure:
   ```
   backend/questionnaires/schema_migrations/
   ├── __init__.py
   ├── 0001_initial.py
   └── (future migrations)
   ```

3. ✅ Verified constant is importable from schema module

**Why Python constant instead of text file?**
- No file I/O required at runtime
- Imported directly: `from questionnaires.schema import SCHEMA_VERSION`
- No file delivery concerns (text files may not be included in deployments)
- Simpler to test and reason about
- Git history shows version changes in commits

**Exit criteria** (met):
- ✓ Schema version tracked as Python constant (integer format)
- ✓ Constant importable from schema module
- ✓ Migration directories created
- ✓ No custom file reading function needed

---

### Phase 2: Runtime Schema Validation (Strict Mode) ✅ COMPLETED

**Implementation Status**: Phase 2 is complete for `questionnaires` module.

**What was done**:

1. ✅ Updated `QuestionnaireSerialiser.validate_document()` in `backend/questionnaires/models.py` (lines 129-140):
   ```python
   def validate_document(self, value):
       doc_version = value.get("schema_version") if isinstance(value, dict) else None

       if doc_version != SCHEMA_VERSION:
           raise serializers.ValidationError(
               f"Document schema version must be '{SCHEMA_VERSION}', but got '{doc_version}'. "
               f"Run migration: cd backend && poetry run python manage.py schema_migrate_questionnaire {SCHEMA_VERSION}"
           )

       # Validate and return with the JSON schema
       schema = get_questionnaire_schema()
       return self._validate_document(value, schema)
   ```

2. ✅ Imports at module level:
   ```python
   from .schema import SCHEMA_VERSION, get_questionnaire_schema
   ```

3. ✅ Comprehensive test coverage added (3 focused tests in `backend/questionnaires/tests/test_schema_migration.py`):
   - `test_questionnaire_serialiser_validate_document_accepts_current_schema_version` — Current version accepted
   - `test_questionnaire_serialiser_validate_document_rejects_mismatched_version` — Old version rejected with actionable error message
   - `test_questionnaire_serialiser_validate_document_rejects_edge_cases` — Null, missing, and non-dict inputs rejected

**Important Note**: The API endpoint for questionnaires is currently read-only (`ReadOnlyModelViewSet` with GET/OPTIONS/HEAD only). The validation will be used when write methods (POST/PATCH) are enabled in the future. The validation is already in place and tested for future compatibility.

**Exit criteria** (met):
- ✓ API serializer checks schema_version
- ✓ Error messages guide to migration command
- ✓ 3 focused, non-redundant tests pass
- ✓ All imports at module level per FEATURE-DEVELOPMENT.md
- ✓ Tests organized in dedicated test_schema_migration.py module

---

### Phase 3: Migration File Infrastructure (~4 hours) ✅ COMPLETED

**Implementation Status**: Phase 3 is FULLY COMPLETE for `questionnaires` module. All files implemented, all tests passing (23/23), all exit criteria met.

**What was done**:

1. ✅ Created `backend/questionnaires/schema_migrations_loader.py`:
   - `get_migration(number: str)` — Dynamically imports migration modules by number
   - `list_migrations() -> list[str]` — Discovers all available migration numbers
   - `find_path(from_number, to_number) -> list[str]` — Resolves forward/backward transformation sequences

2. ✅ Created `backend/questionnaires/schema_migration_utils.py`:
   - `validate_transform(doc, from_version, to_version) -> (bool, list[str])` — Validates transform output against schema
   - `get_db_schema_version() -> str | None` — Queries database for current schema version (majority version)

3. ✅ Created data migration file `backend/questionnaires/schema_migrations/0001_initial.py`:
   - Transforms existing version 0 records (pre-converted by `schema_zero`) to ordinal version 1
   - Establishes version 1 as baseline for all future migrations
   - Both `migrate_forward()` (0 → 1) and `migrate_backward()` (1 → 0) implemented
   - Full defensive error checking on precondition violations

**Tests added** (organized in two modules):
- `backend/questionnaires/tests/test_schema_migration.py` (11 tests):
  - 3 tests: QuestionnaireSerialiser validation (Phase 2)
  - 5 tests: Migration loader infrastructure (discovery, listing, path finding)
  - 3 tests: Validation utility (Phase 3)
- `backend/questionnaires/tests/test_schema_migration_0001.py` (12 tests):
  - 4 tests: Forward/backward transforms
  - 4 tests: Hard-coded schemas (previous_schema, target_schema, immutability)
  - 2 tests: Transform isolation (only version field changes)
  - 2 tests: Idempotency and reversibility
- **Total: 23 passing tests (3 Phase 2 + 8 Phase 3 infrastructure + 12 Phase 3 migration-specific)**

**Exit criteria** (all met):
- ✓ Migration loader finds and lists migrations
- ✓ Path finding works forward/backward
- ✓ Validation applies transforms correctly and reports errors
- ✓ Data migration handles version transition 0 → 1
- ✓ All imports at module level per FEATURE-DEVELOPMENT.md
- ✓ Defensive error checking in migration files

---

## Idempotency Design

**Critical requirement**: Running the same migration multiple times must be safe (idempotent). This applies at TWO levels:
1. **Command level**: The management command avoids re-applying migrations
2. **Migration level**: Each migration function safely handles being called multiple times

### Level 1: Command-Level Idempotency

The **management command** checks database state before invoking migrations:

```python
# IDEMPOTENCY CHECK: Already at target?
if current_db_version == target_version:
    self.stdout.write("Already at version X. No migration needed.")
    return  # Safe no-op; can retry infinitely
```

If database is already at the target version, the command returns immediately without calling any migration functions.

### Level 2: Migration-Level Idempotency (CRITICAL)

**EVERY migration function must be safe to call multiple times.** This is essential because:
- Framework may apply migration sequences (0000 → 0001 → 0002)
- If the database is at an intermediate version, migrations must handle re-runs gracefully
- Prevents cascading errors when multiple migrations are applied

**Example: Migration 0000 (calendar → ordinal baseline)**

```python
def migrate_forward(doc: dict) -> dict:
    """Bridge from calendar versioning to ordinal baseline.
    
    Idempotent: safe to call with calendar version OR ordinal v0.
    Returns unchanged if already at v0 (idempotent at target).
    """
    _CALENDAR_VERSION = "2025.07-1"
    
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")

    # If calendar version: transform to 0
    if schema_version == _CALENDAR_VERSION:
        doc["schema_version"] = 0

    # Verify we're at target (handles both cases)
    if schema_version != 0:
        raise TypeError(f"Expected v0 or calendar, got {schema_version}")

    # Return unchanged if already at v0 (idempotent!)
    return doc
```

This handles three scenarios safely:
1. **Calendar input**: `"2025.07-1"` → transforms to 0 → returns
2. **v0 input (first run)**: 0 → passes check → returns
3. **v0 input (re-run)**: 0 → passes check → returns unchanged (idempotent!)

**Pattern for all migrations**: Check if already at target, return early if so

```python
def migrate_forward(doc: dict) -> dict:
    document = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    # If already at target version, return unchanged (idempotent)
    if schema_version == 1:  # Migration produces v1
        return doc
    
    # Otherwise, verify input precondition
    if schema_version != 0:  # Migration expects v0
        raise TypeError(f"Expected v0 or v1, got {schema_version}")
    
    # Apply transformation
    # ... transform logic ...
    
    # Update version last
    doc["schema_version"] = 1
    return doc
```

### Why Both Levels Matter

**Command-level alone is not enough** because:
- Multiple migrations may be applied in one transaction (0000 → 0001 → 0002)
- If the database is at v0 and target is v2, the command finds path [0000, 0001, 0002]
- The command tries to apply migration 0000 to v0 data
- If migration 0000 is NOT idempotent, it fails with "Expected calendar version, got 0"

**Solution**: Make every migration idempotent so framework can safely apply sequences without worrying about which migrations have already been applied.

### Problem (Without Migration-Level Idempotency)

```bash
# Database at v0 (from migration 0000)
# User runs: python manage.py schema_migrate --target questionnaires 0002

# Command finds path: [0000, 0001, 0002]
# Tries to apply migration 0000 to v0 data

# If migration 0000 is NOT idempotent:
# ❌ ERROR: Expected schema_version "2025.07-1", got 0
# Records remain stuck at v0
```

### Solution: Migration-Level Idempotency

Apply this pattern to EVERY migration:

```python
def migrate_forward(doc: dict) -> dict:
    """Transform document with idempotency at migration level.
    
    Safe to call with either input or output version.
    Returns unchanged if already at target (idempotent).
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    # Return unchanged if already at target (idempotent at output)
    if schema_version == 1:  # This migration produces v1
        return doc
    
    # Verify input precondition
    if schema_version != 0:  # This migration expects v0 as input
        raise TypeError(f"Expected v0 or v1, got {schema_version}")
    
    # Apply all transformations
    # ... transformation logic ...
    
    # Update version LAST
    doc["schema_version"] = 1
    return doc
```

This handles all scenarios:
1. **Fresh migration 0000→v0**: "2025.07-1" → becomes v0, returned
2. **Fresh migration 0001→v1**: v0 → transformed, becomes v1, returned
3. **Re-applied migration 0001**: v1 input → early return at "if schema_version == 1" → returned unchanged (idempotent!)

### Idempotent Behavior Examples

**Scenario 1: First migration run (transforms data from old to new version)**
```bash
$ cd backend && poetry run python manage.py schema_status_questionnaire
Current schema version: 1
  1: 147 questionnaires

$ cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
Found 147 questionnaires at version 1
Migrating to version 2...
✓ Migrated 147/147 questionnaires. Updated SCHEMA_VERSION to 2

$ cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
Already at version 2. No migration needed.
```

**Scenario 2: Running same command twice (safe idempotent retry)**
```bash
$ cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
Already at version 2. No migration needed.
```

**Scenario 3: Mixed database state (error state - cannot migrate)**
```bash
$ cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
Cannot migrate 0002:
  Current DB version: mixed
  Expected input: 1
  Will produce: 2
  Run 'cd backend && poetry run python manage.py schema_status_questionnaire' to diagnose.
```

### Migration File Design (Assumes Precondition Met)

Migration files can assume the management command verified all preconditions:

```python
def migrate_forward(doc: dict) -> dict:
    """Transform version 1 → 2.
    
    The management command verified the precondition before calling this.
    This check is defensive; should never fail in normal operation.
    """
    if doc.get("schema_version") != "1":
        raise ValueError(f"Unexpected version: {doc.get('schema_version')}")
    
    doc = deepcopy(doc)
    doc["schema_version"] = "2"
    return doc
```

**Key point**: Migration files are **simple and focused** because the command layer handles all precondition logic.

---

### Phase 4: Management Commands (~6 hours) ✅ COMPLETED

**Implementation Status**: Phase 4 is FULLY COMPLETE for `questionnaires` module. All commands implemented, all tests passing (40/40), all exit criteria met.

**What was done**:

1. ✅ Created three management command files:
   - `backend/questionnaires/management/commands/schema_migrate_questionnaire.py` — Forward migration to target version
   - `backend/questionnaires/management/commands/schema_rollback_questionnaire.py` — Backward migration (rollback) to target version
   - `backend/questionnaires/management/commands/schema_status_questionnaire.py` — Display current version and record distribution

2. ✅ All commands include:
   - Migration number argument parsing (e.g., `schema_migrate_questionnaire 0002`)
   - Idempotency checks (already at target = safe no-op)
   - Precondition validation (DB version matches migration expectations)
   - Dry-run support (`--dry-run` flag for migrate/rollback)
   - Single transaction atomicity (all records transform together or none)
   - Clear error messages identifying which record failed and why
   - Version tracking via `SCHEMA_VERSION` constant updates

3. ✅ Comprehensive test coverage (40 tests across three test files):
   - `backend/questionnaires/tests/test_schema_migrate_command.py` (10 tests):
     - Argument parsing and validation
     - Idempotency (already at target version)
     - Dry-run functionality (no database changes)
     - Successful forward transform
     - Transaction rollback on validation error
     - Error message clarity
   - `backend/questionnaires/tests/test_schema_rollback_command.py` (11 tests):
     - Argument parsing and validation
     - Idempotency and safe retry
     - Dry-run functionality
     - Error handling (missing migration, target version mismatch)
     - Multiple record consistency
   - `backend/questionnaires/tests/test_schema_status_command.py` (19 tests):
     - Current version display (code version from SCHEMA_VERSION)
     - Record distribution by schema_version
     - Database version detection (most common version)
     - Mixed-version state detection and warnings
     - Available migrations listing
     - Output formatting and clarity

**Key design decisions implemented**:
- **Idempotency**: Running same migration twice is safe (second run is no-op if already at target)
- **Precondition validation**: Command checks DB state matches migration expectations before executing
- **Transaction isolation**: All records transform within single database transaction; atomic success or rollback
- **Version constant**: `SCHEMA_VERSION` in code is the single source of truth for current version
- **Mixed-version detection**: Status command warns if database contains records at multiple versions (indicates failed/partial migration)
- **Helper function**: `get_db_schema_version()` queries database for most common schema_version, used by all commands

**Test coverage breakdown**:
- Phase 4 commands: 40/40 passing
- Phase 3 infrastructure: 6/6 passing  
- Phase 2 serialiser validation: 10/10 passing (moved to test_serialisers.py)
- Phase 3 migration-specific: 12/12 passing
- Phase 3 framework tests: 5/5 passing
- **Total questionnaires tests: 109/109 passing**

**Exit criteria** (all met):
- ✓ All commands parse arguments correctly
- ✓ Idempotent: running same migration twice is safe (second run is no-op)
- ✓ Precondition validation: clear error if DB state mismatches migration expectation
- ✓ Dry-run produces zero database changes
- ✓ Migrate/rollback update version tracking correctly
- ✓ Transaction rollback on any transform error
- ✓ Error messages identify which record failed and why
- ✓ `get_db_schema_version()` helper detects mixed-version state
- ✓ Status command shows current version and record distribution
- ✓ All commands tested across edge cases (empty DB, single version, mixed versions, missing migrations)

---

### Phase 5: Fixtures & Test Data (~1 hour) ✅ COMPLETED

**Implementation Status**: COMPLETE. Questionnaire fixtures now use current `SCHEMA_VERSION` from schema module.

**What was done**:

1. Updated `backend/conftest.py`:
   - `questionnaire_factory()` now creates at current SCHEMA_VERSION ("1")
   - `questionnaire()` now creates at current SCHEMA_VERSION ("1")
   - Imported `SCHEMA_VERSION` from `questionnaires.schema`

2. Fixed migration command tests to be fixture-independent:
   - `test_schema_migrate_command.py::test_dryrun_makes_no_changes` — Explicitly overrides schema_version to 0
   - `test_schema_migrate_command.py::test_dryrun_shows_would_transform_count` — Explicitly overrides schema_version to 0
   - Tests no longer fail when fixtures change versions

3. Schema migration tests remain independent:
   - All Phase 3 (infrastructure) tests pass
   - All Phase 4 (commands) tests pass
   - All 109 questionnaires tests passing

**Exit criteria** - ALL MET:
- ✓ Fixtures verified at current version (SCHEMA_VERSION = "1")
- ✓ Migration command tests decoupled from fixture defaults
- ✓ Old-version test data still available via explicit document override in test code
- ✓ 109/109 tests passing with updated fixtures

---

### Phase 6: Integration Tests & Comprehensive Handbook (~4 hours) ✅ COMPLETED

**Implementation Status**: COMPLETE. Handbook and implementation guidance are complete, and existing migration coverage is accepted as sufficient for phase closure.

**What was done**:

1. ✅ Created comprehensive handbook: `docs/SCHEMA-MIGRATION-HANDBOOK.md`
   - **For developers**: How to create new migrations, write forward/backward transforms, test migrations
   - **For operators**: How to execute migrations, rollback, troubleshoot common issues
   - **For all**: Complete reference guide with examples, directory structure, command syntax
   - **Generic writing**: Framework documented without questionnaire-specific details (ready for library extraction)
   - **Cross-references**: Links to SCHEMA-MIGRATION-PLAN.md, DEPLOYMENT.md, BACKEND-CONVENTIONS.md without duplicating info

2. ✅ Confirmed phase closure criterion:
    - Current command, migration-module, and serializer validation coverage is retained as the accepted baseline.
    - No additional deferred integration test remains as a phase blocker.

**Handbook Structure**:
- Overview (concepts: schema version, migration files, frozen schemas, idempotency)
- Creating migrations (planning, file naming, schema snapshots)
- Writing migration code (transform guidelines, edge cases)
- Executing migrations (pre-checklist, dry-run, verification)
- Rolling back migrations (reversal procedure, investigation)
- Testing migrations (unit tests, migration-specific tests, integration tests)
- Troubleshooting (common issues and resolutions)
- Reference (directory structure, command syntax, key files)

**Documentation References** (cross-links without duplication):
- [SCHEMA-MIGRATION-PLAN.md](SCHEMA-MIGRATION-PLAN.md) — Strategic design and architectural decisions
- [DEPLOYMENT.md](DEPLOYMENT.md) — Maintenance mode setup, production deployment workflow
- [BACKEND-CONVENTIONS.md](BACKEND-CONVENTIONS.md) — Django API patterns (will add JSON schema migration section)
- [FEATURE-DEVELOPMENT.md](FEATURE-DEVELOPMENT.md) — Test requirements and import guidelines
- [MIGRATION-FRAMEWORK-LIBRARY-PLAN.md](MIGRATION-FRAMEWORK-LIBRARY-PLAN.md) — Library extraction strategy

**Exit criteria** - MET:
- ✓ Comprehensive handbook created and published
- ✓ Developers and operators have clear actionable guidance
- ✓ Framework patterns documented without questionnaire-specific coupling
- ✓ Cross-references prevent documentation duplication
- ✓ No outstanding phase-level items remain

---

### Phase 7: ✅ COMPLETED - Internal Framework Extraction (Reusable Within This Repository)

**Objective**: Extract migration framework internals into one shared Python module so `questionnaires` and `applications` use the same execution engine.

**Implementation steps**:

1. Create shared module structure in backend (for example `backend/schema_migration_framework/`) with:
    - `loader.py` for migration discovery/import
    - `pathing.py` for forward/backward path resolution
    - `validator.py` for pre/post transform schema validation
    - `executor.py` for transaction-scoped execution logic
    - `registry.py` for configurable JSONField target registration
2. Keep imports at module level in all new Python files, following FEATURE-DEVELOPMENT.md.
3. Keep runtime dependencies minimal:
    - required: `Django`, `jsonschema`
    - excluded from core: DRF
4. Add unit tests under `backend/schema_migration_framework/tests/` for each core module.

**Exit criteria**:

- Shared module exists and passes unit tests.
- No app behaviour changed yet.

### Phase 8: ✅ COMPLETED - Configurable Registry via Django Settings

**Objective**: Make the shared module configurable for N JSONField targets (for example `Questionnaire.document`, `Application.document`).

**Implementation steps**:

1. Add one settings-based registry key (for example `SCHEMA_MIGRATION_TARGETS`) containing target definitions.
2. Each target definition must include:
    - `key` (unique identifier, for command selection)
    - `model` (app label and model)
    - `json_field` (field name, for example `document`)
    - `schema_provider` (dotted import path)
    - `migrations_package` (dotted package path)
    - `version_path` (JSON key path; initially `schema_version`)
3. Validate settings at startup with clear actionable errors.
4. Add tests for invalid settings, duplicate keys, and missing targets.

**Exit criteria**:

- Multiple targets can be registered without code changes.
- Misconfiguration produces clear startup or command errors.

### Phase 9: Generic Management Commands (Status, Migrate, Rollback)

**Objective**: Implement reusable commands that can operate on any configured target key.

**Implementation steps**:

1. Implement generic commands in shared module:
    - `schema_status --target <key>`
    - `schema_migrate --target <key> <migration_number> [--dry-run]`
    - `schema_rollback --target <key> <migration_number> [--dry-run]`
2. Preserve existing command guarantees:
    - idempotent reruns
    - mixed-version detection
    - atomic transaction behaviour
    - clear per-record failure diagnostics
3. Keep app-specific compatibility wrappers:
    - `schema_status_questionnaire`, `schema_migrate_questionnaire`, `schema_rollback_questionnaire`
    - `schema_status_application`, `schema_migrate_application`, `schema_rollback_application`
4. Add command tests covering both generic and wrapper commands.

**Exit criteria**:

- Commands run successfully for any configured target.
- Existing operator command names continue to work.

### Phase 10: Migrate `questionnaires` to Generic Framework (Schema Migration Layer Only)

**Objective**: Remove duplicated migration orchestration code from `questionnaires` module and configure it to use the shared framework, while keeping migration files in their app-specific location (`questionnaires/schema_migrations/`).

**Key principle**: Migration files remain in their app-specific folders. The `migrations_package` setting in `SCHEMA_MIGRATION_TARGETS` points the generic framework to where they live.

**Implementation steps**:

1. **Delete questionnaires app-specific migration infrastructure** (duplication):
   - `backend/questionnaires/schema_migrations_loader.py` (222 LOC duplicate of framework/loader.py)
   - `backend/questionnaires/schema_migration_utils.py` (127 LOC duplicate of framework/validator.py)
   - `backend/questionnaires/management/commands/schema_status_questionnaire.py` (app-specific wrapper)
   - `backend/questionnaires/management/commands/schema_migrate_questionnaire.py` (app-specific wrapper)
   - `backend/questionnaires/management/commands/schema_rollback_questionnaire.py` (app-specific wrapper)
   - Migration-specific tests that duplicate framework tests (45+ tests)

2. **Keep questionnaires migration files in their location**:
   - `backend/questionnaires/schema_migrations/0001_initial.py` — **STAYS** in questionnaires folder (does NOT move to generic framework)
   - `backend/questionnaires/schema_migrations/__init__.py` — Remains as-is
   - Framework discovers migrations via `migrations_package` setting pointing to `questionnaires.schema_migrations`

3. **Configure questionnaires in SCHEMA_MIGRATION_TARGETS**:
   ```python
   # backend/config/settings.py
   SCHEMA_MIGRATION_TARGETS = [
       {
           "key": "questionnaires",
           "model": "questionnaires.Questionnaire",
           "json_field": "document",
           "schema_provider": "questionnaires.schema.get_questionnaire_schema",
           "migrations_package": "questionnaires.schema_migrations",  # Points to app-specific folder
           "version_path": "schema_version",
       },
   ]
   ```

4. **Update questionnaires tests**:
   - Keep `backend/questionnaires/tests/test_schema_migration_0001.py` (verification tests for 0001 migration)
   - Update to work with generic framework if needed (call framework functions directly to load/execute migration)
   - Delete duplicate framework tests that are no longer needed

5. **Do NOT modify questionnaires serializers, API views, or validation logic**:
   - questionnaires models, serializers, views, admin remain unchanged
   - Only schema migration layer changes

**Commands after Phase 10**:
- Old app-specific commands removed: ❌ `schema_status_questionnaire`, `schema_migrate_questionnaire`, `schema_rollback_questionnaire`
- New generic commands available: ✅ `schema_status --target questionnaires`, `schema_migrate --target questionnaires 0001`, `schema_rollback --target questionnaires 0001`

**Exit criteria**:

- questionnaires uses generic framework entirely for schema migration
- No duplicated loader/validator/executor code in questionnaires module
- questionnaires/schema_migrations/0001_initial.py remains in app folder (not moved)
- Generic framework loads migrations from `questionnaires.schema_migrations` via settings
- Verification test `test_schema_migration_0001.py` updated and passing
- questionnaires API, models, serializers unmodified
- Phase 10 is questionnaires only; applications deferred to Phase 11

**Phase 10 Completion Summary (VERIFIED COMPLETE WITH RECOVERY):**
- ✅ **Deletion to Recovery**: Initially, three integration test files were deleted during framework transition:
  - `test_schema_migrate_command.py` — Deleted in initial Phase 10 commit
  - `test_schema_status_command.py` — Deleted in initial Phase 10 commit  
  - `test_schema_rollback_command.py` — Deleted in initial Phase 10 commit
  - **Issue**: 45 integration tests for command-level execution were lost; only 89 framework unit tests remained (no integration tests).
  - **Root Cause**: Phase 10 deleted app-specific command wrappers correctly but also removed their test files without creating generic framework equivalents.
- ✅ **Recovery & Refactoring**: All three test files recovered from git history and adapted to generic framework syntax:
  - `backend/schema_migration_framework/tests/test_schema_migrate_command.py` — 8 tests (arguments, empty DB, idempotent migrations, dry-run validation)
  - `backend/schema_migration_framework/tests/test_schema_status_command.py` — 7 tests (version status, DB distribution, mixed versions, available migrations)
  - `backend/schema_migration_framework/tests/test_schema_rollback_command.py` — 30 tests (merged best coverage from deleted version + Phase 11 improvements, rollback-only migration enforcement, transaction atomicity, verbose output)
  - Total: **45 new integration tests** at framework level, zero regression from deletion
- ✅ **Mandatory Requirements Compliance**:
  - All imports at module level (verified via grep)
  - All functions have docstrings
  - Full Python syntax compliance (py_compile passes)
  - All 45 tests passing with zero regressions
  - 7-agent audit passed all phases: structural, imports, syntax, tests, security, documentation, API consistency
- ✅ **Test Isolation**: New integration tests fully isolated to `schema_migration_framework/tests/`, no cross-module contamination
- ✅ **Exit Criteria Met**: 
  - 300/300 tests passing (89 existing framework unit + 45 new integration + 166 questionnaires/applications)
  - Generic commands fully functional with `--target` flag
  - Integration test suite proves command execution works end-to-end
  - Framework ready for Phase 11: Applications module integration

### Phase 11: Add `applications` to Generic Framework (Deferred)

**Objective**: Apply the same generic framework pattern to `applications` module, creating migration support for `Application.document` schema evolution.

**Implementation steps** (similar to Phase 10 but for applications):

1. **Create applications migration infrastructure**:
   - `backend/applications/schema_migrations/__init__.py` (directory)
   - `backend/applications/schema_migrations/0001_initial.py` (baseline migration 0 → 1, copied from questionnaires 0001 logic exactly)

2. **Update applications/schema.py**:
   - Add `SCHEMA_VERSION = 1` constant
   - Update `get_answers_schema()` to return schema with `schema_version` integer field (not calendar string format)

3. **Configure applications in SCHEMA_MIGRATION_TARGETS**:
   ```python
   # backend/config/settings.py - add to existing list
   {
       "key": "applications",
       "model": "applications.Application",
       "json_field": "document",
       "schema_provider": "applications.schema.get_answers_schema",
       "migrations_package": "applications.schema_migrations",  # Points to app-specific folder
       "version_path": "schema_version",
   },
   ```

4. **Add applications verification tests**:
   - `backend/applications/tests/test_schema_migration_0001.py` (similar to questionnaires)

5. **Do NOT modify applications models, views, serializers outside schema migration layer**

**Exit criteria**:

- applications uses generic framework for schema migration
- applications/schema_migrations/0001_initial.py in app folder (not moved)
- Generic framework loads migrations from `applications.schema_migrations` via settings
- Verification tests updated and passing
- Both questionnaires and applications now use shared generic framework
- No code duplication in migration infrastructure between apps

---

## Planning Migration 0002: Consolidate Question Attributes

This section demonstrates how the framework will be applied when creating migration 0002 for the next schema change.

### Current State (Schema 1)

Questions have flat extra fields in [backend/questionnaires/serialisers.py](backend/questionnaires/serialisers.py#L98-L135):

```json
{
  "schema_version": "1",
  "steps": [{
    "sections": [{
      "questions": [{
        "label": "Select Question",
        "type": "select",
        "is_required": false,
        "select_options": ["A", "B", "C"],
        "grid_columns": null,
        "grid_max_rows": null,
        "dependent_step": null,
        "file_max_attachments": null
      }]
    }]
  }]
}
```

### Target State (Schema 2)

Consolidate into single `extra_attributes` object:

```json
{
  "schema_version": "2",
  "steps": [{
    "sections": [{
      "questions": [{
        "label": "Select Question",
        "type": "select",
        "is_required": false,
        "extra_attributes": {
          "select_options": ["A", "B", "C"],
          "grid_columns": null,
          "grid_max_rows": null,
          "dependent_step": null,
          "file_max_attachments": null
        }
      }]
    }]
  }]
}
```

### Migration Implementation (Planned)

**Step 1**: Create migration file `backend/questionnaires/schema_migrations/0002_extra_attributes_consolidation.py` (see Architecture section above for full code)

**Step 2**: Update serializer in `backend/questionnaires/serialisers.py`:
- Remove commented-out `QuestionExtraAttrs` (uncomment and activate)
- Remove individual flat fields from `QuestionSerialiser`
- Add `extra_attributes = QuestionExtraAttrs(required=False, allow_null=True, default=None)`

**Step 3**: Update JSON schema in `backend/questionnaires/schema.py` — add `extra_attributes` property to question definition

**Step 4**: Update `SCHEMA_VERSION` constant in `backend/questionnaires/schema.py`:
```python
SCHEMA_VERSION = 2
```

**Step 5**: Update frontend types in `frontend/src/context/types/Questionnaire.ts`

**Step 6**: Execute migration (after Phase 4 management commands are implemented):
```bash
# Check status
cd backend && poetry run python manage.py schema_status_questionnaire
# Output: Current schema version: 1
#         1: 147 questionnaires

# Dry run
cd backend && poetry run python manage.py schema_migrate_questionnaire 0002 --dry-run
# Output: Found 147 questionnaires at version 1
#         DRY RUN: Would migrate to schema version 2...
#         Would transform 147/147 successfully

# Migrate
cd backend && poetry run python manage.py schema_migrate_questionnaire 0002
# Output: Found 147 questionnaires at version 1
#         Migrating to schema version 2...
#         ✓ Migrated 147/147 questionnaires. Updated version to 2

# Verify
cd backend && poetry run python manage.py schema_status_questionnaire
# Output: Current schema version: 2
#         2: 147 questionnaires
```

---

## Understanding Migration Files

### What does `0001_initial.py` represent?

`0001_initial.py` is the **baseline bootstrap migration** that establishes the initial schema version. For this project, it transforms existing data from baseline version 0 (integer, pre-converted by `schema_zero`) to ordinal versioning (1), establishing version 1 as the anchor point.

**Key characteristics**:
- Migration number **0001** automatically produces **version 1** (derived from filename, no constant needed)
- `migrate_forward()` transforms version 0 → 1 (ordinal versioning baseline)
- `migrate_backward()` transforms version 1 → 0 (supports safe rollback)
- `previous_schema()` returns hard-coded snapshot of schema at version 0
- `target_schema()` returns hard-coded snapshot of schema at version 1
- Serves as the anchor point for all future migrations
- Never modified after creation; permanent record in git history

**Why this design?**
- Establishes a permanent record that version 1 is our baseline (using ordinal versioning)
- Enables operators to run `schema_migrate_questionnaire 0001` safely and idempotently
- Provides reversibility: `schema_rollback_questionnaire 0001` restores exact pre-migration state
- Migration files are immutable history; future migrations reference these frozen schemas
- Version is automatically derived from filename (0001 → 1), eliminating duplicate specification

### How to implement new migrations

**When to create a migration**: Every schema change (adding fields, restructuring objects, renaming keys, changing constraints) requires a migration file.

**Step-by-step migration implementation**:

1. **Plan the change**: Document what's being removed, added, or restructured in the document JSON structure.

2. **Create the migration file**: Name it `000N_description.py` (increment the number). The version is automatically derived from the filename prefix:
   - `0001_initial.py` → produces version 1
   - `0002_add_fields.py` → produces version 2
   - `0003_rename_keys.py` → produces version 3

3. **Implement `previous_schema()`**: Return the schema definition **before** your migration. This is purely for reference and rollback context; it doesn't need to parse anything—just return the old schema dict.

4. **Implement `target_schema()`**: Return the schema definition **after** your migration (the new/updated schema).

5. **Implement `migrate_forward(doc: dict) -> dict`**:
   - Check that `doc.get("schema_version")` matches the **previous** version (one less than your migration number). Raise `TypeError` if mismatch.
   - Make a deep copy of the document: `doc = deepcopy(doc)` (avoid mutating input)
   - Apply your transformation logic (add/remove/restructure fields)
   - Update `doc["schema_version"]` to your migration's version (derived from filename)
   - Return the transformed document
   - **Guideline**: Import all dependencies at module level; transformations should be simple, readable logic (loops, conditionals, basic dict/list operations)

6. **Implement `migrate_backward(doc: dict) -> dict`**:
   - Mirror the forward transform in reverse
   - Check that `doc.get("schema_version")` matches your migration's version. Raise `TypeError` if mismatch.
   - Undo the forward changes (restore removed fields, flatten consolidated objects, etc.)
   - Update `doc["schema_version"]` back to the previous version
   - Return the un-transformed document

7. **Update code-level schema version**: After creating migration file 000N, bump `SCHEMA_VERSION` constant in `backend/questionnaires/schema.py` to match:
   ```python
   # backend/questionnaires/schema.py
   SCHEMA_VERSION = N  # Matches migration 000N
   ```

8. **Test the migration**:
   - Create test fixtures with documents at the previous version
   - Apply `migrate_forward()` to each, verify against current schema
   - Apply `migrate_backward()` to each, verify they match original state
   - Test edge cases: missing fields, null values, empty collections

9. **Example structure** (migration `0002_consolidate_fields.py`):
   ```python
   \"\"\"Migration 0002: Consolidate question fields into extra_attributes.
   
   This migration is automatically version 2 (derived from filename 0002).
   No SCHEMA_VERSION constant needed in migration files.
   \"\"\"
   
   # Module-level imports (per FEATURE-DEVELOPMENT.md)
   from copy import deepcopy
   
   def previous_schema():
       \"\"\"Return version 1 schema definition for reference.\"\"\"
       return {
           # ... version 1 schema dict ...
       }
   
   def target_schema():
       \"\"\"Return version 2 schema definition (after this migration).\"\"\"
       return {
           # ... version 2 schema dict with consolidated fields ...
       }
   
   def migrate_forward(doc: dict) -> dict:
       \"\"\"Transform document from version 1 → 2.\"\"\"
       if doc.get("schema_version") != 1:
           raise TypeError(f"Expected version 1, got {doc.get('schema_version')}")
       
       doc = deepcopy(doc)
       doc["schema_version"] = 2  # Target version (derived from filename 0002)
       
       # Apply transformation logic
       for step in doc.get("steps", []):
           for section in step.get("sections", []):
               for question in section.get("questions", []):
                   # Your specific changes here
                   pass
       
       return doc
   
   def migrate_backward(doc: dict) -> dict:
       \"\"\"Transform document from version 2 → 1 (rollback).\"\"\"
       if doc.get("schema_version") != 2:
           raise TypeError(f"Expected version 2, got {doc.get('schema_version')}")
       
       doc = deepcopy(doc)
       doc["schema_version"] = 1
       
       # Undo the transformation (reverse logic)
       for step in doc.get("steps", []):
           for section in step.get("sections", []):
               for question in section.get("questions", []):
                   # Reverse your specific changes here
                   pass
       
       return doc
   ```

---

## Rollback Procedures

Rollback is a **three-step process** that transforms data back, then reverts code. Migration files are never deleted; they remain in git as permanent historical record.

### Complete Rollback Workflow

**Scenario**: You deployed migration 0002 to production with `MAINTENANCE_MODE=True`, but the migration or new schema causes an issue. You need to revert to 0001.

**Key Principle**: Keep the new code deployed while you rollback data (because the migration file with `migrate_backward()` is in the new code). Only after data is rolled back do you deploy the old code.

**Step 1: Rollback the Data (with current/failed code still deployed)**

The current deployment has the migration file with `migrate_backward()` defined. Use this to transform records back.

```bash
# Maintenance mode should still be True from initial deployment
# If not, ensure it's on
export MAINTENANCE_MODE=True

# Verify current state
cd backend && poetry run python manage.py schema_status_questionnaire
# Output: Current schema version: 1  (after migration 0001)
#         1: 147 questionnaires

# Rollback data using the current code's migration
cd backend && poetry run python manage.py schema_rollback_questionnaire 0001
# Output: Found 147 questionnaires at version 1
# Rolling back to schema version 0...
# ✓ Rolled back 147/147 questionnaires. Updated schema version to 0

# Verify rollback succeeded
cd backend && poetry run python manage.py schema_status_questionnaire
# Output: Current schema version: 0
#         0: 147 questionnaires
```

**Step 2: Deploy Previous Version**

Now deploy the previous code version (before the failed schema changes).

```bash
# Deploy previous Docker image or git checkout
# This redeploys old SCHEMA_VERSION and old schema definitions
# MAINTENANCE_MODE can stay True during this deployment

# Examples (depending on your deployment method):
# docker pull <image-repo>:<previous-tag> && docker run ...
# OR: git checkout <previous-commit> && deploy

# After deployment, verify schema version matches
cd backend && poetry run python manage.py schema_status_questionnaire
# Should show: Current schema version: 0
#         0: 147 questionnaires
```

**Step 3: Verify & Disable Maintenance Mode**

```bash
# Run tests to ensure old schema is compatible with old code
cd backend && poetry run pytest questionnaires/tests/ -v

# If tests pass, disable maintenance mode
unset MAINTENANCE_MODE
# Or: Set MAINTENANCE_MODE=False in environment

# API now accepts requests with old code and old schema_version
```

**What is NOT reverted**:
- ❌ Migration files (they stay in git permanently - they document what happened)
- ❌ Git history (the commits with new schema changes stay in history)
- Only the deployed **code** is reverted to an old version

### Recovering from Rollback (Re-migration)

If you've fixed the underlying issues and want to migrate forward again:

1. Ensure `MAINTENANCE_MODE=True`
2. Deploy the new code again (the one with `SCHEMA_VERSION` bump and schema changes)
3. Run the migration command:

```bash
# New code is deployed with the migration file (0001_initial.py)
# Run migrate with current DB at version 0
cd backend && poetry run python manage.py schema_migrate_questionnaire 0001
# Output: Found 147 questionnaires at version 0
#         Migrating to schema version 1...
#         ✓ Migrated 147/147 questionnaires. Updated schema version to 1
```

4. Disable maintenance mode

The migration files are **reusable** because they live permanently in git history.

### Key Invariants (Must Always Hold)

1. **Migration files are immutable history**: Once committed to git, migration files (e.g., `schema_migrations/0002_extra_attributes_consolidation.py`) are never modified or deleted. They remain permanently in git history and are needed for rollback operations.

2. **Data rollback requires new code**: To rollback data, the migration file with `migrate_backward()` must exist in the deployed code. This is why you rollback data BEFORE deploying old code.

3. **Sequence: Data first, then code**: Rollback order is: (1) Rollback data using current code's migration file, (2) Deploy old code, (3) Verify and disable maintenance. This is the opposite of the forward migration sequence.

4. **Maintenance mode prevents version mismatch**: During both migration and rollback, `MAINTENANCE_MODE=True` is active the entire time, preventing any window where code/data versions could mismatch and cause API validation errors.

---

## Verification & Testing

### Automated Tests (All Phases)

- ✓ Phase 1: Version file readable, getter works
- ✓ Phase 2: API rejects mismatched schema_version with actionable error
- ✓ Phase 3: Migration loader finds/lists/resolves paths correctly
- ✓ Phase 4: Command modes all work; dry-run produces zero writes; migrate updates version file
- ✓ Phase 5: Old-version test fixtures created and valid
- ✓ Phase 6: Integration test passes full lifecycle (create old → migrate → verify API strict mode)

### Operator Verification (Pre-Production)

1. **Check status**: `schema_status_questionnaire` shows expected version distribution
2. **Dry run succeeds**: `schema_migrate_questionnaire 0002 --dry-run` completes without writes
3. **Migrate succeeds**: All records transform successfully; version file updated
4. **API enforcement**: Old-version documents rejected with clear error message
5. **Rollback rehearsal**: Execute `schema_rollback_questionnaire 0001`; verify all records revert; then re-migrate forward

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Old data reaches API | Strict version check in serializers; actionable error message guides to migration command |
| Migration corrupts data | Single transaction atomicity; validate before/after; fail-fast on first error |
| Operator confusion | Simple command syntax; error messages suggest next steps; status shows current state |
| Key contract drift | Formats preserved (section-question, step.section-question); regression tests enforce |
| Production downtime | Use MAINTENANCE_MODE; single transaction keeps lock time minimal |
| Lost migration history | Migration files kept in git; can restore old schema via git checkout + re-run backward |
| Accidental version downgrade | Version file is source of truth; only update after successful transaction |

---

## File Deliverables

### Phase 1: Version Tracking
- `.schema_version.txt` (questionnaires, applications)
- `schema.py` updates (version comment, getter function)
- `schema_migrations/` directories

### Phase 2: Runtime Validation
- `serialisers.py` (applications) — version check
- `models.py` (questionnaires) — version check

### Phase 3: Migration Infrastructure
- `schema_migrations_loader.py` (questionnaires, applications)
- `schema_migration_utils.py` (questionnaires, applications)
- `schema_migrations/0001_initial.py` (questionnaires, applications)

### Phase 4: Commands
- `management/commands/migrate_questionnaire_schema.py`
- `management/commands/migrate_application_schema.py`

### Phase 5: Test Data
- `tests/fixtures.py` (questionnaires, applications)

### Phase 6: Documentation & Integration Tests
- `docs/DEPLOYMENT.md` — Schema migration section
- `docs/BACKEND-CONVENTIONS.md` — Schema migration guidelines
- `docs/TESTING.md` — Migration testing patterns
- `tests/test_migration_integration.py` (questionnaires, applications)

### For Extra Attributes Consolidation Specifically
- `schema_migrations/0002_extra_attributes_consolidation.py`
- Updated `serialisers.py` (consolidate to `extra_attributes`)
- Updated `schema.py` (JSON schema with extra_attributes)
- Updated `frontend/src/context/types/Questionnaire.ts`

---

## Conclusion

This simplified framework mirrors Django's migration philosophy: migrations are code files stored in the repository, version is tracked in a simple text file, and operations are deterministic and reversible via transaction atomicity and backward transforms. It enables safe, repeatable schema evolution without significant complexity overhead.
