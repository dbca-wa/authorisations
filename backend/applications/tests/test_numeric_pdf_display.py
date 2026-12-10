"""
Test suite for numeric display in PDF rendering and grid cells.

This test suite verifies that numeric formatting works correctly for both
top-level questions and grid column definitions, with decimal_max_places
specified at different nesting levels.
"""

from django.test import TestCase
from applications.models import _normalise_answer_value, _build_grid_rows


class TestNumericPDFDisplay(TestCase):
    """Test numeric formatting in PDF rendering."""

    def test_normalise_number_with_decimal_max_places_in_config(self):
        """Format 2.26 with decimal_max_places in config (question format)."""
        question = {"type": "number", "config": {"decimal_max_places": 2}}
        value = 2.26
        result = _normalise_answer_value(question, value)
        self.assertEqual(result, "2.26")

    def test_normalise_number_with_decimal_max_places_at_top_level(self):
        """Format 2.26 with decimal_max_places at top level (grid column format)."""
        # Grid columns have decimal_max_places at the top level, not nested in config
        column = {"type": "number", "label": "Dose", "decimal_max_places": 2}
        value = 2.26
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "2.26")

    def test_normalise_number_42_44_grid_column_format_dp3(self):
        """Format 42.44 with decimal_max_places=3 in grid column format."""
        column = {"type": "number", "label": "Concentration", "decimal_max_places": 3}
        value = 42.44
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42.440")

    def test_normalise_number_150_555556_grid_column_format_dp6(self):
        """Format 150.555556 with decimal_max_places=6 in grid column format."""
        column = {"type": "number", "label": "Dose (mL/kg)", "decimal_max_places": 6}
        value = 150.555556
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "150.555556")

    def test_normalise_integer_42_dp0(self):
        """Format integer 42 with decimal_max_places=0."""
        column = {"type": "number", "decimal_max_places": 0}
        value = 42
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42")

    def test_normalise_float_42_5_uses_banker_rounding_dp0(self):
        """Format 42.5 with decimal_max_places=0 uses banker's rounding to '42'."""
        column = {"type": "number", "decimal_max_places": 0}
        value = 42.5
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42")

    def test_normalise_number_missing_decimal_max_places_defaults_0(self):
        """Missing decimal_max_places defaults to 0."""
        question = {"type": "number"}
        value = 2.567
        result = _normalise_answer_value(question, value)
        self.assertEqual(result, "3")

    def test_normalise_number_none_value(self):
        """None value returns None."""
        question = {"type": "number", "decimal_max_places": 2}
        value = None
        result = _normalise_answer_value(question, value)
        self.assertIsNone(result)

    def test_normalise_number_empty_string_value(self):
        """Empty string value returns None."""
        question = {"type": "number", "decimal_max_places": 2}
        value = ""
        result = _normalise_answer_value(question, value)
        self.assertIsNone(result)

    def test_normalise_number_zero_with_padding(self):
        """Format 0 with decimal_max_places=2 produces '0.00'."""
        question = {"type": "number", "config": {"decimal_max_places": 2}}
        value = 0
        result = _normalise_answer_value(question, value)
        self.assertEqual(result, "0.00")

    def test_normalise_number_negative_value(self):
        """Format negative number -2.26 with decimal_max_places=2."""
        column = {"type": "number", "decimal_max_places": 2}
        value = -2.26
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "-2.26")

    def test_normalise_number_very_small_value(self):
        """Format very small value 0.001 with decimal_max_places=3."""
        column = {"type": "number", "decimal_max_places": 3}
        value = 0.001
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "0.001")


class TestBuildGridRows(TestCase):
    """Test grid row formatting for PDF."""

    def test_build_grid_rows_numeric_columns_exact_user_scenario(self):
        """Grid rows match exact user screenshot scenario."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Dose (mg/kg)", "decimal_max_places": 2},
                    {"type": "number", "label": "Concentration", "decimal_max_places": 3},
                    {"type": "number", "label": "Dose (mL/kg)", "decimal_max_places": 6},
                ]
            }
        }
        raw_value = [
            {"Dose (mg/kg)": 42, "Concentration": 314, "Dose (mL/kg)": 150}
        ]
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "42.00")
        self.assertEqual(result[0][1], "314.000")
        self.assertEqual(result[0][2], "150.000000")

    def test_build_grid_rows_decimal_values(self):
        """Grid rows with decimal input values."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Dose (mg/kg)", "decimal_max_places": 2},
                    {"type": "number", "label": "Concentration", "decimal_max_places": 3},
                    {"type": "number", "label": "Dose (mL/kg)", "decimal_max_places": 6},
                ]
            }
        }
        raw_value = [
            {"Dose (mg/kg)": 2.26, "Concentration": 42.44, "Dose (mL/kg)": 150.555556}
        ]
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "2.26")
        self.assertEqual(result[0][1], "42.440")
        self.assertEqual(result[0][2], "150.555556")

    def test_build_grid_rows_mixed_column_types(self):
        """Grid with mixed column types formats each appropriately."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "text", "label": "Drug Name"},
                    {"type": "number", "label": "Dose", "decimal_max_places": 2},
                ]
            }
        }
        raw_value = [
            {"Drug Name": "Aspirin", "Dose": 100.5}
        ]
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "Aspirin")
        self.assertEqual(result[0][1], "100.50")

    def test_build_grid_rows_multiple_rows(self):
        """Grid with multiple rows formats each row correctly."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Value", "decimal_max_places": 2}
                ]
            }
        }
        raw_value = [
            {"Value": 1.111},
            {"Value": 2.222},
            {"Value": 3.333},
        ]
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 3)
        self.assertEqual(result[0][0], "1.11")
        self.assertEqual(result[1][0], "2.22")
        self.assertEqual(result[2][0], "3.33")

    def test_build_grid_rows_empty_grid(self):
        """Empty grid returns empty list."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Value", "decimal_max_places": 2}
                ]
            }
        }
        raw_value = []
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 0)

    def test_build_grid_rows_non_list_value(self):
        """Non-list grid value returns empty list."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Value", "decimal_max_places": 2}
                ]
            }
        }
        raw_value = "not a list"
        
        result = _build_grid_rows(question, raw_value)
        
        self.assertEqual(len(result), 0)

