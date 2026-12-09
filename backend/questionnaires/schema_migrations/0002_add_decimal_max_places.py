"""Migration 0002: Add decimal_max_places configuration to questions and grid columns.

This migration adds support for numeric precision configuration via the decimal_max_places
field. This field controls the number of decimal places allowed for number-type questions
and grid columns (0-10 decimal places, validated up to 10).

Forward transform (v1 → v2):
    Adds decimal_max_places field to question config objects and grid column definitions.
    Existing questions and grid columns default to null (which is treated as 0).
    
Backward transform (v2 → v1):
    Removes decimal_max_places field from all question config objects and grid columns.
    This is a safe rollback operation that preserves all other configuration.

Rationale:
    - Enables flexible numeric precision for form fields
    - Allows UI components to derive step values and apply rounding
    - Grid columns can have precision independent of root questions
    - Backwards compatible: missing decimal_max_places defaults to 0 (no decimal places)

Usage:
    python manage.py schema_migrate_documents --app questionnaires --target 2
    python manage.py schema_migrate_documents --app questionnaires --target 1 --rollback
"""

from copy import deepcopy


def previous_schema():
    """Return the schema structure for version 1 (without decimal_max_places).
    
    Hard-coded schema snapshot of v1: question configuration without decimal_max_places field.
    This is the state after consolidating question config into nested object.
    """
    return {
        "$id": "https://example.com/arrays.schema.json",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "description": "JSON Schema definition for a questionnaire with steps, sections, and questions.",
        "title": "Questionnaire Schema",
        "type": "object",
        "properties": {
            "schema_version": {
                "type": "integer",
                "minimum": 0,
                "title": "Schema version",
                "default": 1,
                "readOnly": True,
                "description": "The version of the questionnaire schema.",
            },
            "steps": {
                "title": "Steps",
                "type": "array",
                "items": {"$ref": "#/$defs/step"},
                "minItems": 1,
            },
        },
        "required": ["schema_version", "steps"],
        "additionalProperties": False,
        "$defs": {
            "step": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "maxLength": 100,
                        "minLength": 1,
                        "title": "Title",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 100,
                        "title": "Description",
                    },
                    "sections": {
                        "type": "array",
                        "items": {"$ref": "#/$defs/section"},
                        "minItems": 1,
                        "title": "Sections",
                    },
                },
                "required": ["title", "sections"],
            },
            "section": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "maxLength": 100,
                        "minLength": 1,
                        "title": "Title",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 3000,
                        "title": "Description",
                    },
                    "questions": {
                        "type": "array",
                        "items": {"$ref": "#/$defs/question"},
                        "minItems": 1,
                        "title": "Questions",
                    },
                },
                "required": ["title", "questions"],
            },
            "question": {
                "type": "object",
                "properties": {
                    "label": {
                        "type": "string",
                        "maxLength": 500,
                        "minLength": 1,
                        "title": "Label",
                    },
                    "type": {
                        "type": "string",
                        "enum": [
                            "text",
                            "textarea",
                            "number",
                            "checkbox",
                            "select",
                            "date",
                            "file",
                            "grid",
                        ],
                        "enumNames": [
                            "Text",
                            "Textarea Multi-line",
                            "Numeric",
                            "Checkbox",
                            "Multiple Choice Select",
                            "Date",
                            "File Upload",
                            "Grid (Matrix of options)",
                        ],
                        "title": "Type",
                    },
                    "is_required": {
                        "type": "boolean",
                        "title": "Is required",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 1000,
                        "title": "Description",
                    },
                    "config": {
                        "type": "object",
                        "properties": {
                            "select_options": {
                                "type": ["array", "null"],
                                "items": {"type": "string", "maxLength": 100},
                                "maxItems": 50,
                                "title": "Select options",
                            },
                            "grid_columns": {
                                "type": ["array", "null"],
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "label": {
                                            "type": "string",
                                            "maxLength": 255,
                                            "title": "Label",
                                        },
                                        "type": {
                                            "type": "string",
                                            "enum": [
                                                "text",
                                                "textarea",
                                                "number",
                                                "checkbox",
                                                "select",
                                                "date",
                                            ],
                                            "title": "Type",
                                        },
                                        "description": {
                                            "type": "string",
                                            "maxLength": 255,
                                            "title": "Description",
                                        },
                                        "select_options": {
                                            "type": ["array", "null"],
                                            "items": {
                                                "type": "string",
                                                "maxLength": 50,
                                            },
                                            "maxItems": 50,
                                            "title": "Select options",
                                        },
                                    },
                                    "required": ["label", "type"],
                                },
                                "maxItems": 10,
                                "title": "Grid columns",
                            },
                            "grid_max_rows": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 20,
                                "title": "Grid max rows",
                            },
                            "dependent_step": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 10,
                                "title": "Dependent step",
                            },
                            "file_max_attachments": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 20,
                                "title": "File max attachments",
                            },
                            "hint": {
                                "type": ["string", "null"],
                                "maxLength": 3000,
                                "title": "Hint",
                            },
                        },
                    },
                },
                "required": ["label", "type"],
            },
        },
    }


def target_schema():
    """Return the schema structure for version 2 (with decimal_max_places).
    
    Hard-coded schema snapshot of v2: question configuration and grid columns now include
    the decimal_max_places field for numeric precision control (0-10 decimal places, validated up to 10).
    """
    return {
        "$id": "https://example.com/arrays.schema.json",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "description": "JSON Schema definition for a questionnaire with steps, sections, and questions.",
        "title": "Questionnaire Schema",
        "type": "object",
        "properties": {
            "schema_version": {
                "type": "integer",
                "minimum": 0,
                "title": "Schema version",
                "default": 2,
                "readOnly": True,
                "description": "The version of the questionnaire schema.",
            },
            "steps": {
                "title": "Steps",
                "type": "array",
                "items": {"$ref": "#/$defs/step"},
                "minItems": 1,
            },
        },
        "required": ["schema_version", "steps"],
        "additionalProperties": False,
        "$defs": {
            "step": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "maxLength": 100,
                        "minLength": 1,
                        "title": "Title",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 100,
                        "title": "Description",
                    },
                    "sections": {
                        "type": "array",
                        "items": {"$ref": "#/$defs/section"},
                        "minItems": 1,
                        "title": "Sections",
                    },
                },
                "required": ["title", "sections"],
            },
            "section": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "maxLength": 100,
                        "minLength": 1,
                        "title": "Title",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 3000,
                        "title": "Description",
                    },
                    "questions": {
                        "type": "array",
                        "items": {"$ref": "#/$defs/question"},
                        "minItems": 1,
                        "title": "Questions",
                    },
                },
                "required": ["title", "questions"],
            },
            "question": {
                "type": "object",
                "properties": {
                    "label": {
                        "type": "string",
                        "maxLength": 500,
                        "minLength": 1,
                        "title": "Label",
                    },
                    "type": {
                        "type": "string",
                        "enum": [
                            "text",
                            "textarea",
                            "number",
                            "checkbox",
                            "select",
                            "date",
                            "file",
                            "grid",
                        ],
                        "enumNames": [
                            "Text",
                            "Textarea Multi-line",
                            "Numeric",
                            "Checkbox",
                            "Multiple Choice Select",
                            "Date",
                            "File Upload",
                            "Grid (Matrix of options)",
                        ],
                        "title": "Type",
                    },
                    "is_required": {
                        "type": "boolean",
                        "title": "Is required",
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 1000,
                        "title": "Description",
                    },
                    "config": {
                        "type": "object",
                        "properties": {
                            "decimal_max_places": {
                                "type": ["integer", "null"],
                                "minimum": 0,
                                "maximum": 10,
                                "title": "Decimal places",
                            },
                            "select_options": {
                                "type": ["array", "null"],
                                "items": {"type": "string", "maxLength": 100},
                                "maxItems": 50,
                                "title": "Select options",
                            },
                            "grid_columns": {
                                "type": ["array", "null"],
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "label": {
                                            "type": "string",
                                            "maxLength": 255,
                                            "title": "Label",
                                        },
                                        "type": {
                                            "type": "string",
                                            "enum": [
                                                "text",
                                                "textarea",
                                                "number",
                                                "checkbox",
                                                "select",
                                                "date",
                                            ],
                                            "title": "Type",
                                        },
                                        "description": {
                                            "type": "string",
                                            "maxLength": 255,
                                            "title": "Description",
                                        },
                                        "decimal_max_places": {
                                            "type": ["integer", "null"],
                                            "minimum": 0,
                                            "maximum": 10,
                                            "title": "Decimal places",
                                        },
                                        "select_options": {
                                            "type": ["array", "null"],
                                            "items": {
                                                "type": "string",
                                                "maxLength": 50,
                                            },
                                            "maxItems": 50,
                                            "title": "Select options",
                                        },
                                    },
                                    "required": ["label", "type"],
                                },
                                "maxItems": 10,
                                "title": "Grid columns",
                            },
                            "grid_max_rows": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 20,
                                "title": "Grid max rows",
                            },
                            "dependent_step": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 10,
                                "title": "Dependent step",
                            },
                            "file_max_attachments": {
                                "type": ["integer", "null"],
                                "minimum": 1,
                                "maximum": 20,
                                "title": "File max attachments",
                            },
                            "hint": {
                                "type": ["string", "null"],
                                "maxLength": 3000,
                                "title": "Hint",
                            },
                        },
                    },
                },
                "required": ["label", "type"],
            },
        },
    }


def migrate_forward(doc: dict) -> dict:
    """Transform document from schema v1 to v2, adding decimal_max_places configuration.
    
    Adds decimal_max_places field (defaulting to null) to:
    - Question config objects
    - Grid column definitions
    
    This is a safe forward migration that preserves all existing configuration while
    enabling the new precision feature. Missing decimal_max_places defaults to null, which
    is treated as 0 by the application (no decimal places).
    
    Precondition: document.schema_version is 1 (without decimal_max_places).
    Postcondition: document.schema_version is 2 (with decimal_max_places).
    
    Args:
        doc: Questionnaire document at schema version 1
    
    Returns:
        Transformed document with schema_version = 2 and decimal_max_places added
    
    Raises:
        TypeError: If schema_version is not 1
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    if schema_version != 1:
        raise TypeError(f"Expected schema_version 1, got {schema_version}")
    
    # Iterate through all steps/sections/questions and add decimal_max_places
    for step in doc.get("steps", []):
        for section in step.get("sections", []):
            for question in section.get("questions", []):
                # Add decimal_max_places to question config (if config exists)
                config = question.get("config")
                if config is None:
                    config = {}
                    question["config"] = config
                
                # Only add if not already present
                if "decimal_max_places" not in config:
                    config["decimal_max_places"] = None
                
                # Also add to all grid columns if present
                grid_columns = config.get("grid_columns")
                if grid_columns and isinstance(grid_columns, list):
                    for column in grid_columns:
                        if isinstance(column, dict) and "decimal_max_places" not in column:
                            column["decimal_max_places"] = None
    
    # Update schema version
    doc["schema_version"] = 2
    
    return doc


def migrate_backward(doc: dict) -> dict:
    """Transform document from schema v2 back to v1, removing decimal_max_places.
    
    Removes decimal_max_places field from:
    - Question config objects
    - Grid column definitions
    
    This is a safe backward migration that preserves all other configuration. The
    decimal_max_places field is optional and can be safely removed without data loss.
    
    Precondition: document.schema_version is 2 (with decimal_max_places).
    Postcondition: document.schema_version is 1 (without decimal_max_places).
    
    Args:
        doc: Questionnaire document at schema version 2
    
    Returns:
        Transformed document with schema_version = 1 and decimal_max_places removed
    
    Raises:
        TypeError: If schema_version is not 2
    """
    doc = deepcopy(doc)
    schema_version = doc.get("schema_version")
    
    if schema_version != 2:
        raise TypeError(f"Expected schema_version 2, got {schema_version}")
    
    # Iterate through all steps/sections/questions and remove decimal_max_places
    for step in doc.get("steps", []):
        for section in step.get("sections", []):
            for question in section.get("questions", []):
                # Remove decimal_max_places from question config
                config = question.get("config")
                if config and isinstance(config, dict):
                    config.pop("decimal_max_places", None)
                
                # Also remove from all grid columns if present
                grid_columns = config.get("grid_columns") if config else None
                if grid_columns and isinstance(grid_columns, list):
                    for column in grid_columns:
                        if isinstance(column, dict):
                            column.pop("decimal_max_places", None)
    
    # Update schema version
    doc["schema_version"] = 1
    
    return doc
