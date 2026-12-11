"""Tests for questionnaire schema migration 0002 decimal precision support."""

import importlib
from copy import deepcopy

import pytest

from schema_migration_framework.executor import get_migrations_package_path
from schema_migration_framework.loader import get_migration

pytestmark = [pytest.mark.unit, pytest.mark.django_db]

importlib.import_module("questionnaires.schema_migrations")
_MIGRATIONS_PACKAGE_PATH = get_migrations_package_path("questionnaires.schema_migrations")


@pytest.fixture
def migration_0002():
    """Load migration 0002 through the schema migration framework."""
    return get_migration("0002", _MIGRATIONS_PACKAGE_PATH)


@pytest.fixture
def version_one_document():
    """Return a questionnaire document before decimal precision configuration."""
    return {
        "schema_version": 1,
        "steps": [
            {
                "title": "Measurements",
                "sections": [
                    {
                        "title": "Values",
                        "questions": [
                            {
                                "label": "Concentration",
                                "type": "number",
                                "config": {"hint": "Root numeric field"},
                            },
                            {
                                "label": "Results",
                                "type": "grid",
                                "config": {
                                    "grid_columns": [
                                        {"label": "Dose", "type": "number"},
                                        {"label": "Note", "type": "text"},
                                    ]
                                },
                            },
                        ],
                    }
                ],
            }
        ],
    }


def test_schema_versions_progress_from_one_to_two(migration_0002):
    """Expose matching previous and target schema versions."""
    assert migration_0002.previous_schema()["properties"]["schema_version"]["default"] == 1
    assert migration_0002.target_schema()["properties"]["schema_version"]["default"] == 2


def test_forward_adds_decimal_max_places_without_mutating_source(
    migration_0002,
    version_one_document,
):
    """Add root and grid precision fields while leaving the source document unchanged."""
    original = deepcopy(version_one_document)

    migrated = migration_0002.migrate_forward(version_one_document)

    assert migrated["schema_version"] == 2
    root_question, grid_question = migrated["steps"][0]["sections"][0]["questions"]
    assert root_question["config"]["decimal_max_places"] is None
    assert grid_question["config"]["decimal_max_places"] is None
    assert [column["decimal_max_places"] for column in grid_question["config"]["grid_columns"]] == [
        None,
        None,
    ]
    assert version_one_document == original


def test_forward_preserves_explicit_decimal_max_places(migration_0002, version_one_document):
    """Keep explicitly configured precision values during forward migration."""
    root_question, grid_question = version_one_document["steps"][0]["sections"][0]["questions"]
    root_question["config"]["decimal_max_places"] = 3
    grid_question["config"]["grid_columns"][0]["decimal_max_places"] = 2

    migrated = migration_0002.migrate_forward(version_one_document)

    migrated_questions = migrated["steps"][0]["sections"][0]["questions"]
    assert migrated_questions[0]["config"]["decimal_max_places"] == 3
    assert migrated_questions[1]["config"]["grid_columns"][0]["decimal_max_places"] == 2


def test_backward_removes_decimal_max_places(migration_0002, version_one_document):
    """Remove root and grid precision fields during rollback."""
    migrated = migration_0002.migrate_forward(version_one_document)

    restored = migration_0002.migrate_backward(migrated)

    root_question, grid_question = restored["steps"][0]["sections"][0]["questions"]
    assert restored["schema_version"] == 1
    assert "decimal_max_places" not in root_question["config"]
    assert "decimal_max_places" not in grid_question["config"]
    assert all(
        "decimal_max_places" not in column
        for column in grid_question["config"]["grid_columns"]
    )


@pytest.mark.parametrize("version", [0, 2])
def test_forward_rejects_other_versions(migration_0002, version_one_document, version):
    """Reject forward migration outside schema version 1."""
    version_one_document["schema_version"] = version

    with pytest.raises(TypeError, match=f"Expected schema_version 1, got {version}"):
        migration_0002.migrate_forward(version_one_document)


@pytest.mark.parametrize("version", [0, 1])
def test_backward_rejects_other_versions(migration_0002, version_one_document, version):
    """Reject rollback outside schema version 2."""
    version_one_document["schema_version"] = version

    with pytest.raises(TypeError, match=f"Expected schema_version 2, got {version}"):
        migration_0002.migrate_backward(version_one_document)
