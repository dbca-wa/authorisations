"""Migration 0001: Unify numeric types to support decimal precision.

This migration simplifies the numeric type system by consolidating integer and
floating-point numbers into a single `number` type with non-negative constraint.

Schema change (v0 → v1):
    Before: `_PRIMITIVE_TYPES` accepts integer (minimum: 0) and boolean/string/null
    After: `_PRIMITIVE_TYPES` accepts number (minimum: 0) and boolean/string/null
    
    Key point: JSON Schema `number` type accepts both integers (42) and floats (3.14).
    All existing integer answer values remain valid under the new `number` type.

Data handling:
    - No data transformation required: existing integers (42, 100, 0) are valid numbers
    - Explicit: this migration clearly documents that integers are numbers
    - Future decimal answers will also be valid numbers under the same type
    
Backward migration (v1 → v0):
    - Detects decimal values (floats with fractional parts) before rollback
    - REFUSES rollback if decimals exist (prevents silent data loss)
    - Operator must remove decimal answers before rollback is allowed
    - Safe to use only immediately after forward migration, before decimal data written
    
Rationale:
    - Enables decimal precision for numeric fields (0-10 decimal places via config, validated up to 10)
    - Removes semantic confusion: single numeric type, not dual integer/decimal types
    - Aligns with JSON Schema: number type already includes integers by definition
    - Simpler validation and display logic: one type to handle, not multiple

Usage:
    Forward:  python manage.py schema_migrate_documents --app applications --target 1
    Backward: python manage.py schema_migrate_documents --app applications --target 0 --rollback
              (only succeeds if no decimal values in answers)
"""

from copy import deepcopy


def previous_schema():
    """Return schema version 0 structure (integer + primitive types only).
    
    Hard-coded snapshot of v0: answers accept string, integer (minimum 0),
    boolean, and null types.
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


def target_schema():
    """Return schema version 1 structure (unified number type with minimum constraint).
    
    Hard-coded snapshot of v1: answers accept string, number (minimum 0),
    boolean, and null types. The `number` type includes both integers and floats.
    """
    _PRIMITIVE_TYPES = [
        {"type": "string"},
        {"type": "number", "minimum": 0},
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
                "default": 1,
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
    """Transform document from schema v0 to v1.
    
    Forward migration: unifies integer and number into single `number` type (minimum: 0).
    
    Why no data transformation is needed:
        - JSON Schema `number` type accepts integers (42) and floats (3.14) equally
        - All existing integer answers (42, 100, 0, etc.) are valid under `number` type
        - Precision control is managed by questionnaire config (decimal_max_places), not type
        - No schema validation error will occur for existing integer data in v1
    
    Precondition: document.schema_version is 0
    Postcondition: document.schema_version is 1 (all existing integers remain valid)
    
    Args:
        doc: Application document at schema version 0
    
    Returns:
        Transformed document with schema_version = 1
        
    Raises:
        TypeError: If schema_version is not 0
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    if schema_version != 0:
        raise TypeError(f"Expected schema_version 0, got {schema_version}")
    
    # Update schema version
    # Existing integer values remain valid: integers are numbers per JSON Schema
    doc["schema_version"] = 1
    
    return doc


def migrate_backward(doc: dict) -> dict:
    """Transform document from schema v1 back to v0 with safety checks.
    
    Backward migration: reverts to integer-only type from unified number type.
    
    SAFETY MECHANISM:
        Before allowing rollback, scans all answer values to detect decimals
        (floats with fractional parts like 3.14, 2.5, etc.). If ANY decimal
        values are found, raises ValueError to PREVENT SILENT DATA LOSS.
    
    When is rollback safe?
        - Immediately after forward migration, before any decimal answers written
        - After manually removing all decimal-precision answers from database
        
    When will rollback fail?
        - If document contains any decimal values (3.14, 2.5, 0.1, etc.)
        - Operator must address these before rollback is allowed
    
    Precondition: document.schema_version is 1 (numbers allowed)
    Postcondition: document.schema_version is 0 (integers only)
    
    Args:
        doc: Application document at schema version 1
    
    Returns:
        Transformed document with schema_version = 0 and all floats as ints
        
    Raises:
        TypeError: If schema_version is not 1
        ValueError: If document contains decimal values (data loss prevention)
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    if schema_version != 1:
        raise TypeError(f"Expected schema_version 1, got {schema_version}")
    
    # SAFETY CHECK: Detect decimal values (floats with fractional parts)
    # Collect all issues to report them together
    decimal_locations = []
    
    for step_idx, step_state in enumerate(doc.get("steps", [])):
        answers = step_state.get("answers", {})
        
        for question_key, answer_value in answers.items():
            # Check scalar number answers (root questions)
            if isinstance(answer_value, float) and not isinstance(answer_value, bool):
                # Check if this float has a fractional part
                if answer_value != int(answer_value):
                    decimal_locations.append(
                        f"Step {step_idx}, Question {question_key}: {answer_value}"
                    )
            
            # Check grid answers (arrays of rows with cells)
            elif isinstance(answer_value, list):
                for row_idx, row in enumerate(answer_value):
                    if isinstance(row, dict):
                        for cell_key, cell_value in row.items():
                            if isinstance(cell_value, float) and not isinstance(cell_value, bool):
                                if cell_value != int(cell_value):
                                    decimal_locations.append(
                                        f"Step {step_idx}, Question {question_key}, Grid Row {row_idx}, "
                                        f"Column '{cell_key}': {cell_value}"
                                    )
    
    # If decimals found, raise error to prevent rollback
    if decimal_locations:
        error_msg = (
            "Cannot rollback to v0: document contains decimal values that would be lost. "
            "Rollback would truncate these values to integers, causing permanent data loss.\n\n"
            "Decimal values found:\n"
        )
        for location in decimal_locations:
            error_msg += f"  - {location}\n"
        error_msg += (
            "\nTo proceed with rollback, manually remove or update these decimal answers "
            "in the application, then retry the migration."
        )
        raise ValueError(error_msg)
    
    # Safe to rollback: convert all floats to integers (should all be whole numbers)
    for step_state in doc.get("steps", []):
        answers = step_state.get("answers", {})
        
        for question_key, answer_value in answers.items():
            if isinstance(answer_value, float) and not isinstance(answer_value, bool):
                answers[question_key] = int(answer_value)
            
            elif isinstance(answer_value, list):
                for row in answer_value:
                    if isinstance(row, dict):
                        for cell_key, cell_value in row.items():
                            if isinstance(cell_value, float) and not isinstance(cell_value, bool):
                                row[cell_key] = int(cell_value)
    
    # Update schema version
    doc["schema_version"] = 0
    
    return doc

