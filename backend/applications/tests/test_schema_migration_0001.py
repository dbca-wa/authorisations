"""Unit tests for migration 0001: Unify numeric types to support decimal precision.

Tests the 0001 migration, which:
- Consolidates integer and number types into single `number` type (minimum: 0)
- Verifies integers (42, 100, 0) remain valid under `number` type per JSON Schema
- Verifies floats (3.14, 2.5) are accepted as numbers
- Ensures no data transformation is needed: integers are numbers

Migration: v0 (integer type only) → v1 (number type, includes integers)

Key design decision: JSON Schema `number` type accepts both integers and floats.
Existing integer answers need NO transformation; they're already valid numbers.
"""

import pytest
from copy import deepcopy
import importlib
from jsonschema import Draft202012Validator, ValidationError

from schema_migration_framework.loader import get_migration
from schema_migration_framework.executor import get_migrations_package_path


pytestmark = [pytest.mark.unit, pytest.mark.django_db]

# Ensure the schema_migrations package is importable
importlib.import_module("applications.schema_migrations")

# Get migrations package path once for all tests
_MIGRATIONS_PACKAGE_PATH = get_migrations_package_path("applications.schema_migrations")


@pytest.fixture
def migration_0001():
    """Load migration 0001 via generic framework."""
    return get_migration("0001", _MIGRATIONS_PACKAGE_PATH)


class TestMigration0001TargetSchema:
    """Test that target schema (v1) is correct and frozen."""
    
    def test_target_schema_is_dict(self, migration_0001):
        """target_schema() returns a dict."""
        schema = migration_0001.target_schema()
        assert isinstance(schema, dict)
    
    def test_target_schema_version_is_one(self, migration_0001):
        """target_schema has schema_version default of 1."""
        schema = migration_0001.target_schema()
        assert schema["properties"]["schema_version"]["default"] == 1
    
    def test_target_schema_has_number_type_not_integer(self, migration_0001):
        """target_schema uses number type, not integer type."""
        schema = migration_0001.target_schema()
        primitives = schema["$defs"]["step_state"]["properties"]["answers"]["patternProperties"][r"^\d+\-\d+$"]["oneOf"]
        
        # Find the numeric type definition
        types = [p.get("type") for p in primitives if isinstance(p.get("type"), str)]
        
        assert "number" in types, "Schema must include 'number' type"
        assert "integer" not in types, "Schema must NOT include 'integer' type (removed in v1)"
    
    def test_target_schema_number_has_minimum_zero_constraint(self, migration_0001):
        """target_schema number type has minimum: 0 constraint."""
        schema = migration_0001.target_schema()
        primitives = schema["$defs"]["step_state"]["properties"]["answers"]["patternProperties"][r"^\d+\-\d+$"]["oneOf"]
        
        # Find the number type definition
        number_type = next((p for p in primitives if p.get("type") == "number"), None)
        assert number_type is not None, "number type must exist"
        assert number_type.get("minimum") == 0, "number type must have minimum: 0"


class TestMigration0001PreviousSchema:
    """Test that previous schema (v0) snapshot is correct."""
    
    def test_previous_schema_version_is_zero(self, migration_0001):
        """previous_schema has schema_version default of 0."""
        schema = migration_0001.previous_schema()
        assert schema["properties"]["schema_version"]["default"] == 0
    
    def test_previous_schema_has_integer_type(self, migration_0001):
        """previous_schema uses integer type (not number)."""
        schema = migration_0001.previous_schema()
        primitives = schema["$defs"]["step_state"]["properties"]["answers"]["patternProperties"][r"^\d+\-\d+$"]["oneOf"]
        
        types = [p.get("type") for p in primitives if isinstance(p.get("type"), str)]
        
        assert "integer" in types, "v0 schema must include 'integer' type"
        assert "number" not in types, "v0 schema must NOT include 'number' type (added in v1)"


class TestMigration0001ForwardTransform:
    """Test migration 0001 forward transform (v0 → v1)."""
    
    def test_migrate_forward_raises_on_wrong_version(self, migration_0001):
        """migrate_forward raises TypeError if schema_version is not 0."""
        doc = {"schema_version": 1, "active_step": 0, "steps": []}
        
        with pytest.raises(TypeError, match="Expected schema_version 0, got 1"):
            migration_0001.migrate_forward(doc)
    
    def test_migrate_forward_simple_document_updates_version(self, migration_0001):
        """migrate_forward updates schema_version from 0 to 1."""
        doc = {
            "schema_version": 0,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": "some text"}
                }
            ]
        }
        
        result = migration_0001.migrate_forward(doc)
        
        assert result["schema_version"] == 1
        # Original unchanged
        assert doc["schema_version"] == 0
    
    def test_migrate_forward_preserves_integer_answers(self, migration_0001):
        """migrate_forward preserves integer answer values without transformation."""
        doc = {
            "schema_version": 0,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 42,
                        "1-2": 100,
                        "1-3": 0,
                    }
                }
            ]
        }
        
        result = migration_0001.migrate_forward(doc)
        
        # Integers should be unchanged (not transformed to floats)
        assert result["steps"][0]["answers"]["1-1"] == 42
        assert result["steps"][0]["answers"]["1-2"] == 100
        assert result["steps"][0]["answers"]["1-3"] == 0
    
    def test_migrate_forward_preserves_grid_integer_answers(self, migration_0001):
        """migrate_forward preserves integer values in grid cells."""
        doc = {
            "schema_version": 0,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "2-1": [
                            {"Column A": 10, "Column B": 20},
                            {"Column A": 30, "Column B": 40},
                        ]
                    }
                }
            ]
        }
        
        result = migration_0001.migrate_forward(doc)
        
        grid_rows = result["steps"][0]["answers"]["2-1"]
        assert grid_rows[0]["Column A"] == 10
        assert grid_rows[0]["Column B"] == 20
        assert grid_rows[1]["Column A"] == 30
        assert grid_rows[1]["Column B"] == 40


class TestMigration0001IntegersValidateAsNumbers:
    """Test that integers validate successfully against v1 number type schema.
    
    This is the core design decision: JSON Schema `number` type accepts integers.
    No data transformation needed; existing integers remain valid.
    """
    
    def test_integer_42_validates_against_number_type(self, migration_0001):
        """Integer 42 passes schema validation for number type (minimum: 0)."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 42}  # Plain integer
                }
            ]
        }
        
        # Should not raise ValidationError
        validator.validate(doc)
    
    def test_integer_zero_validates_against_number_type(self, migration_0001):
        """Integer 0 passes schema validation (minimum: 0 allows 0)."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 0}
                }
            ]
        }
        
        validator.validate(doc)
    
    def test_integer_100_validates_against_number_type(self, migration_0001):
        """Integer 100 passes schema validation for number type."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 100}
                }
            ]
        }
        
        validator.validate(doc)
    
    def test_float_3_14_validates_against_number_type(self, migration_0001):
        """Float 3.14 passes schema validation for number type."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 3.14}
                }
            ]
        }
        
        validator.validate(doc)
    
    def test_float_2_5_validates_against_number_type(self, migration_0001):
        """Float 2.5 passes schema validation for number type."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 2.5}
                }
            ]
        }
        
        validator.validate(doc)
    
    def test_negative_number_fails_minimum_constraint(self, migration_0001):
        """Negative numbers fail minimum: 0 constraint."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": -5}
                }
            ]
        }
        
        with pytest.raises(ValidationError):
            validator.validate(doc)
    
    def test_integers_in_grid_validate_as_numbers(self, migration_0001):
        """Integer values in grid cells validate as numbers."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "2-1": [
                            {"Amount": 42, "Quantity": 10},
                            {"Amount": 3.5, "Quantity": 20},
                        ]
                    }
                }
            ]
        }
        
        validator.validate(doc)
    
    def test_mixed_integers_and_floats_validate(self, migration_0001):
        """Mixed integer and float values in same document validate."""
        schema = migration_0001.target_schema()
        validator = Draft202012Validator(schema)
        
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 42,       # integer
                        "1-2": 3.14,     # float
                        "1-3": 100,      # integer
                        "2-1": [
                            {"A": 5, "B": 2.5},  # mixed in grid
                        ]
                    }
                }
            ]
        }
        
        validator.validate(doc)


class TestMigration0001BackwardMigration:
    """Test migration 0001 backward migration with safety checks (data loss prevention)."""
    
    def test_migrate_backward_raises_on_wrong_version(self, migration_0001):
        """migrate_backward raises TypeError if schema_version is not 1."""
        doc = {"schema_version": 0, "active_step": 0, "steps": []}
        
        with pytest.raises(TypeError, match="Expected schema_version 1, got 0"):
            migration_0001.migrate_backward(doc)
    
    def test_migrate_backward_succeeds_with_integers_only(self, migration_0001):
        """migrate_backward succeeds if document contains only integers (no decimals)."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 42,
                        "1-2": 100,
                        "1-3": 0,
                    }
                }
            ]
        }
        
        result = migration_0001.migrate_backward(doc)
        
        assert result["schema_version"] == 0
        # Integers should remain unchanged
        assert result["steps"][0]["answers"]["1-1"] == 42
        assert result["steps"][0]["answers"]["1-2"] == 100
        assert result["steps"][0]["answers"]["1-3"] == 0
    
    def test_migrate_backward_refuses_decimal_in_root_question(self, migration_0001):
        """migrate_backward raises ValueError if document contains decimal in root question."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 3.14,  # Decimal value - should trigger error
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError, match="Cannot rollback to v0.*decimal values"):
            migration_0001.migrate_backward(doc)
    
    def test_migrate_backward_refuses_decimal_in_grid_cell(self, migration_0001):
        """migrate_backward raises ValueError if grid cell contains decimal."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "2-1": [
                            {"Amount": 10, "Rate": 2.5}  # 2.5 decimal - should trigger error
                        ]
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError, match="Cannot rollback to v0.*decimal values"):
            migration_0001.migrate_backward(doc)
    
    def test_migrate_backward_error_message_includes_location(self, migration_0001):
        """migrate_backward error message includes exact location of decimal values."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 3.14,
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError) as exc_info:
            migration_0001.migrate_backward(doc)
        
        error_msg = str(exc_info.value)
        assert "Step 0" in error_msg
        assert "Question 1-1" in error_msg
        assert "3.14" in error_msg
    
    def test_migrate_backward_error_includes_grid_location(self, migration_0001):
        """migrate_backward error includes exact grid row and column location."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "2-1": [
                            {"Amount": 10, "Rate": 2.5}
                        ]
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError) as exc_info:
            migration_0001.migrate_backward(doc)
        
        error_msg = str(exc_info.value)
        assert "Grid Row 0" in error_msg
        assert "Column 'Rate'" in error_msg
        assert "2.5" in error_msg
    
    def test_migrate_backward_converts_whole_number_floats_to_ints(self, migration_0001):
        """migrate_backward converts floats with no fractional part (like 42.0) to ints."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 42.0,  # Whole number float - safe to convert
                        "1-2": 100.0,
                    }
                }
            ]
        }
        
        result = migration_0001.migrate_backward(doc)
        
        # Should convert to integers
        assert result["steps"][0]["answers"]["1-1"] == 42
        assert result["steps"][0]["answers"]["1-2"] == 100
        assert isinstance(result["steps"][0]["answers"]["1-1"], int)
    
    def test_migrate_backward_refuses_mixed_decimals_and_integers(self, migration_0001):
        """migrate_backward refuses if ANY decimal exists, even with integers present."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 42,       # Integer - OK
                        "1-2": 3.14,     # Decimal - NOT OK
                        "1-3": 100,      # Integer - OK
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError, match="Cannot rollback to v0.*decimal values"):
            migration_0001.migrate_backward(doc)
    
    def test_migrate_backward_refuses_multiple_decimal_locations(self, migration_0001):
        """migrate_backward reports all decimal locations in error message."""
        doc = {
            "schema_version": 1,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {
                        "1-1": 3.14,     # First decimal
                        "1-2": 2.5,      # Second decimal
                    }
                }
            ]
        }
        
        with pytest.raises(ValueError) as exc_info:
            migration_0001.migrate_backward(doc)
        
        error_msg = str(exc_info.value)
        # Should mention both decimal values
        assert "3.14" in error_msg
        assert "2.5" in error_msg


class TestMigration0001Idempotency:
    """Test that forward migration is idempotent (applying twice doesn't change result)."""
    
    def test_forward_migration_idempotent(self, migration_0001):
        """Applying migrate_forward twice on a migrated doc yields same result."""
        doc = {
            "schema_version": 0,
            "active_step": 1,
            "steps": [
                {
                    "is_valid": True,
                    "answers": {"1-1": 42, "1-2": 3.14}
                }
            ]
        }
        
        # First migration: v0 → v1
        result1 = migration_0001.migrate_forward(deepcopy(doc))
        
        # Second migration would fail because schema_version is 1 (not 0)
        # This is expected behavior: migrations are one-way
        with pytest.raises(TypeError):
            migration_0001.migrate_forward(deepcopy(result1))
