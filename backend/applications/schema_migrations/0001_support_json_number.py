"""Migration 0001: Add support for JSON number type in application answers.

This migration extends the application answers schema to support JSON number type
(in addition to integer) for numeric answer values. This enables storing decimal numbers
with configurable precision (0-4 decimal places) as defined by questionnaire questions.

Forward transform (v0 → v1):
    Adds {"type": "number"} to the _PRIMITIVE_TYPES list, allowing JSON numbers
    (floats/decimals) as valid answer values. All existing integer values remain valid.
    
Backward transform (v1 → v0):
    Removes {"type": "number"} from the primitive types. This is a safe rollback because:
    - All JSON numbers with zero fractional part can be represented as integers
    - During rollback, any stored number values are converted to integers
    - This ensures v0 compatibility

Rationale:
    - Enables decimal precision for numeric form fields
    - Supports decimal_places configuration (0-4 decimals per field)
    - Backwards compatible: existing integer answers continue to work
    - Forward compatible: number answers can be converted to integers if needed

Usage:
    python manage.py schema_migrate_documents --app applications --target 1
    python manage.py schema_migrate_documents --app applications --target 0 --rollback
"""

from copy import deepcopy


def previous_schema():
    """Return the schema structure for version 0 (integers only).
    
    Hard-coded schema snapshot of v0: answers accept string, integer (min 0),
    boolean, and null types. JSON numbers are NOT allowed.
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


def target_schema():
    """Return the schema structure for version 1 (with JSON number support).
    
    Hard-coded schema snapshot of v1: answers now accept string, integer (min 0),
    number (JSON numbers/decimals), boolean, and null types. This enables storage
    of decimal values with configurable precision.
    """
    _PRIMITIVE_TYPES = [
        {"type": "string"},
        {"type": "integer", "minimum": 0},
        {"type": "number"},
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
    """Transform document from schema v0 to v1, enabling JSON number support.
    
    This is a purely structural schema change - no data transformation needed.
    All existing integer values (v0) are valid numbers (v1).
    The schema now ALLOWS JSON numbers; existing documents with only integers
    remain valid.
    
    Precondition: document.schema_version is 0 (integers only).
    Postcondition: document.schema_version is 1 (integers + numbers).
    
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
    # Note: No data transformation needed - all existing integers are valid numbers
    doc["schema_version"] = 1
    
    return doc


def migrate_backward(doc: dict) -> dict:
    """Transform document from schema v1 back to v0, removing JSON number support.
    
    This is a rollback that removes the ability to store JSON numbers, reverting
    to integer-only storage. During rollback, any stored number values are
    converted to integers by rounding to nearest integer.
    
    Precondition: document.schema_version is 1 (integers + numbers).
    Postcondition: document.schema_version is 0 (integers only).
    
    Args:
        doc: Application document at schema version 1
    
    Returns:
        Transformed document with schema_version = 0 and numbers converted to integers
    
    Raises:
        TypeError: If schema_version is not 1
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    if schema_version != 1:
        raise TypeError(f"Expected schema_version 1, got {schema_version}")
    
    # Convert all number values to integers in answers
    for step_state in doc.get("steps", []):
        answers = step_state.get("answers", {})
        
        for question_key, answer_value in answers.items():
            # Handle scalar number answers (root questions)
            if isinstance(answer_value, float) and not isinstance(answer_value, bool):
                # Convert float to integer by rounding
                answers[question_key] = int(round(answer_value))
            
            # Handle grid answers (array of rows)
            elif isinstance(answer_value, list):
                for row in answer_value:
                    if isinstance(row, dict):
                        for cell_key, cell_value in row.items():
                            if isinstance(cell_value, float) and not isinstance(cell_value, bool):
                                # Convert float to integer by rounding
                                row[cell_key] = int(round(cell_value))
    
    # Update schema version
    doc["schema_version"] = 0
    
    return doc
