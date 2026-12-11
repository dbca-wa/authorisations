"""
Test suite for numeric display in PDF rendering and grid cells.

This test suite verifies that numeric values are displayed as raw values in PDF,
with the expectation that the frontend has already rounded values before sending
to the backend. Backend simply displays values as-is without formatting.
"""

from django.test import TestCase
from applications.models import _normalise_answer_value, _build_grid_rows


class TestNumericPDFDisplay(TestCase):
    """Test numeric display in PDF rendering (raw values, no formatting)."""

    def test_normalise_number_already_rounded_dp2(self):
        """Display rounded value 2.26 as-is (frontend responsibility to round)."""
        question = {"type": "number", "config": {"decimal_max_places": 2}}
        value = 2.26  # Already rounded by frontend
        result = _normalise_answer_value(question, value)
        self.assertEqual(result, "2.26")

    def test_normalise_number_at_top_level_already_rounded(self):
        """Display rounded value 2.26 from grid column (frontend already rounded)."""
        # Grid columns have decimal_max_places at the top level, not nested in config
        column = {"type": "number", "label": "Dose", "decimal_max_places": 2}
        value = 2.26  # Already rounded by frontend
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "2.26")

    def test_normalise_number_integer_no_padding(self):
        """Display integer 42 as '42' (no padding with zeros)."""
        column = {"type": "number", "label": "Concentration", "decimal_max_places": 3}
        value = 42  # Already rounded by frontend, integer value
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42")

    def test_normalise_number_already_at_max_precision(self):
        """Display value 150.555556 as-is (already at precision)."""
        column = {"type": "number", "label": "Dose (mL/kg)", "decimal_max_places": 6}
        value = 150.555556  # Already at max precision
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "150.555556")

    def test_normalise_integer_zero_no_padding(self):
        """Display integer 0 as '0' (no padding)."""
        column = {"type": "number", "decimal_max_places": 2}
        value = 0  # Integer zero
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "0")

    def test_normalise_float_already_rounded_to_zero_decimals(self):
        """Display 42.0 as '42.0' (frontend already handled rounding)."""
        column = {"type": "number", "decimal_max_places": 0}
        value = 42.0  # Already rounded by frontend to 0 decimals
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42.0")

    def test_normalise_number_missing_decimal_max_places(self):
        """Missing decimal_max_places - display raw value as-is."""
        question = {"type": "number"}
        value = 2.567  # Raw value, no rounding by backend
        result = _normalise_answer_value(question, value)
        self.assertEqual(result, "2.567")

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

    def test_normalise_number_negative_value_already_rounded(self):
        """Display negative number -2.26 as-is (frontend already rounded)."""
        column = {"type": "number", "decimal_max_places": 2}
        value = -2.26  # Already rounded by frontend
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "-2.26")

    def test_normalise_number_very_small_value(self):
        """Display very small value 0.001 as-is."""
        column = {"type": "number", "decimal_max_places": 3}
        value = 0.001  # Already at precision
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "0.001")

    def test_normalise_number_unrounded_value_displays_raw(self):
        """Unrounded value from frontend displays as raw (backend doesn't round)."""
        column = {"type": "number", "decimal_max_places": 3}
        value = 42.11223344  # NOT rounded by frontend
        result = _normalise_answer_value(column, value)
        self.assertEqual(result, "42.11223344")


class TestBuildGridRows(TestCase):
    """Test grid row display in PDF (raw values, no formatting)."""

    def test_build_grid_rows_integers_no_padding(self):
        """Grid rows with integers display as '42', not '42.00'."""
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
        self.assertEqual(result[0][0], "42")
        self.assertEqual(result[0][1], "314")
        self.assertEqual(result[0][2], "150")

    def test_build_grid_rows_already_rounded_decimal_values(self):
        """Grid rows with pre-rounded decimal values display as-is."""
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
        self.assertEqual(result[0][1], "42.44")
        self.assertEqual(result[0][2], "150.555556")

    def test_build_grid_rows_mixed_column_types(self):
        """Grid with mixed column types displays each appropriately."""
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
        self.assertEqual(result[0][1], "100.5")

    def test_build_grid_rows_multiple_rows_no_rounding(self):
        """Grid with multiple rows displays each raw value as-is."""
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
        self.assertEqual(result[0][0], "1.111")
        self.assertEqual(result[1][0], "2.222")
        self.assertEqual(result[2][0], "3.333")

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

    def test_build_grid_rows_unrounded_values_display_raw(self):
        """Unrounded values from frontend display as raw (backend doesn't format)."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Concentration", "decimal_max_places": 3}
                ]
            }
        }
        raw_value = [
            {"Concentration": 42.11223344}  # NOT rounded by frontend
        ]

        result = _build_grid_rows(question, raw_value)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "42.11223344")

    def test_build_grid_rows_mixed_rounded_unrounded_values(self):
        """Grid rows with mix of rounded and unrounded values display raw."""
        question = {
            "type": "grid",
            "config": {
                "grid_columns": [
                    {"type": "number", "label": "Value1", "decimal_max_places": 2},
                    {"type": "number", "label": "Value2", "decimal_max_places": 2},
                ]
            }
        }
        raw_value = [
            {"Value1": 2.26, "Value2": 2.445}  # Mixed: one rounded, one not
        ]

        result = _build_grid_rows(question, raw_value)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][0], "2.26")  # Already rounded
        self.assertEqual(result[0][1], "2.445")  # Not rounded (displays raw)

