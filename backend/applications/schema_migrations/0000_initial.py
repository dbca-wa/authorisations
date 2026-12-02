"""Migration 0000: Bridge from calendar to ordinal versioning.

Forward-only migration that transforms calendar versioning ("2025.09-1")
to ordinal versioning (0, 1, 2, ...).

Usage:
    python manage.py schema_migrate --target applications 0001
    Transforms "2025.09-1" → version 0 → version 1

Note: This migration handles forward transformation only. Once at ordinal
versioning (v0+), you cannot rollback to calendar versions. Calendar versions
are pre-migration baseline states, not outputs of the versioning system.

This eliminates the need for the separate schema_zero command.
"""

from copy import deepcopy


def previous_schema():
    """Return permissive schema for legacy/unversioned documents.
    
    Accepts any application structure without requiring schema_version field.
    This allows documents at calendar version or completely unversioned state
    to pass validation before migration to v0.
    """
    return {
        "type": "object",
        "additionalProperties": True,  # Accept any structure
    }


def target_schema():
    """Return the schema structure for version 0 (integer baseline).
    
    Hard-coded schema snapshot matching the v0 baseline state.
    """
    _PRIMITIVE_TYPES = [
        {"type": "string"},
        {"type": "integer", "minimum": 0},
        {"type": "boolean"},
        {"type": "null"},
    ]

    return {
        "$id": "https://example.com/arrays.schema.json",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "description": "JSON Schema definition for an application answers to a questionnaire.",
        "title": "Application Answers Schema",
        "type": "object",
        "additionalProperties": False,
        "required": ["schema_version", "active_step", "steps"],
        "properties": {
            "schema_version": {
                "type": "integer",
                "minimum": 0,
                "title": "Schema version",
                "default": 0,
                "readOnly": True,
                "description": "The version of the application answers schema.",
            },
            "active_step": {
                "type": "integer",
                "title": "Active step",
                "minimum": 0,
            },
            "steps": {
                "title": "Step States",
                "type": "array",
                "items": {"$ref": "#/$defs/step_state"},
                "minItems": 1,
            },
        },
        "$defs": {
            "step_state": {
                "type": "object",
                "title": "Step State",
                "additionalProperties": False,
                "required": ["is_valid", "answers"],
                "properties": {
                    "is_valid": {"type": ["boolean", "null"], "default": None},
                    "answers": {"$ref": "#/$defs/answers"},
                },
            },
            "answers": {
                "type": "object",
                "title": "Answers",
                "additionalProperties": False,
                "properties": {},
                "patternProperties": {
                    r"^\d+\-\d+$": {
                        "oneOf": [
                            *_PRIMITIVE_TYPES,
                            {"$ref": "#/$defs/grid_answer"},
                            {"$ref": "#/$defs/file_attachments"},
                        ],
                    },
                },
            },
            "grid_answer": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": {"oneOf": _PRIMITIVE_TYPES},
                },
            },
            "file_attachments": {
                "type": "array",
                "items": {"type": "string", "format": "uuid"},
                "minItems": 1,
                "maxItems": 20,
            },
        },
    }


def migrate_forward(doc: dict) -> dict:
    """Transform: legacy/unversioned → version 0 (ordinal baseline).
    
    Handles three input states:
    1. Calendar version ("2025.09-1"): Migrate to v0
    2. Unversioned/legacy (no schema_version field): Add schema_version = 0
    3. Already at v0 (schema_version = 0): Idempotent, return unchanged
    
    This bootstrap migration adds schema_version = 0 to documents, enabling
    all subsequent versioned migrations.
    
    Args:
        doc: Application document at any legacy state
    
    Returns:
        Document with schema_version = 0
    
    Raises:
        TypeError: If document is already versioned at v1+ (cannot reverse).
    """
    _CALENDAR_VERSION = "2025.09-1"

    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")

    # Case 1: Calendar versioned document
    if schema_version == _CALENDAR_VERSION:
        doc["schema_version"] = schema_version = 0
    # Case 2: Unversioned/legacy document (no schema_version field)
    elif schema_version is None:
        doc["schema_version"] = schema_version = 0
    # Case 3: Already at v0 (idempotent)
    elif schema_version == 0:
        pass
    # Error: Document already versioned at v1+
    else:
        raise TypeError(
            f"Expected schema_version '{_CALENDAR_VERSION}', None (legacy), or 0, got {schema_version}"
        )

    return doc


def migrate_backward(doc: dict) -> dict:
    """Rollback from version 0 is not supported.
    
    Migration 0000 is the bootstrap migration from legacy/calendar versioning
    to ordinal versioning. Rolling back would require reverting to an unsupported
    legacy state, which is not permitted.
    
    Raises:
        RuntimeError: Always, to prevent rollback from v0 to legacy state.
    """
    raise RuntimeError(
        "Cannot rollback from schema version 0 (ordinal) to legacy/calendar versioning. "
        "This migration is forward-only."
    )




