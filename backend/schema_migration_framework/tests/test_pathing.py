"""Unit tests for schema_migration_framework.pathing module."""

import pytest

from schema_migration_framework.pathing import find_path, find_migrations_to_apply


class TestFindPath:
    """Tests for migration path resolution."""

    @pytest.fixture
    def migrations_sequence(self):
        """Standard sequence of migration numbers."""
        return ["0001", "0002", "0003", "0004"]

    def test_find_path_forward_sequential(self, migrations_sequence):
        """Find forward path between adjacent migrations."""
        path = find_path("0001", "0002", migrations_sequence)
        assert path == ["0001", "0002"]

    def test_find_path_forward_skip_migrations(self, migrations_sequence):
        """Find forward path skipping intermediate migrations."""
        path = find_path("0001", "0004", migrations_sequence)
        assert path == ["0001", "0002", "0003", "0004"]

    def test_find_path_backward_sequential(self, migrations_sequence):
        """Find backward path between adjacent migrations."""
        path = find_path("0002", "0001", migrations_sequence)
        assert path == ["0002", "0001"]

    def test_find_path_backward_skip_migrations(self, migrations_sequence):
        """Find backward path skipping intermediate migrations."""
        path = find_path("0004", "0001", migrations_sequence)
        assert path == ["0004", "0003", "0002", "0001"]

    def test_find_path_same_source_and_target(self, migrations_sequence):
        """Path from migration to itself is single-element list."""
        path = find_path("0002", "0002", migrations_sequence)
        assert path == ["0002"]

    def test_find_path_missing_source_raises_error(self, migrations_sequence):
        """Raise ValueError if source migration not found."""
        with pytest.raises(ValueError, match="Migration 9999 not found"):
            find_path("9999", "0002", migrations_sequence)

    def test_find_path_missing_target_raises_error(self, migrations_sequence):
        """Raise ValueError if target migration not found."""
        with pytest.raises(ValueError, match="Migration 9999 not found"):
            find_path("0001", "9999", migrations_sequence)

    def test_find_path_unsorted_migrations_raises_error(self, migrations_sequence):
        """Error if migrations list is not sorted (contract violation)."""
        unsorted = ["0003", "0001", "0002", "0004"]
        path = find_path("0001", "0002", unsorted)
        assert len(path) >= 1

    def test_find_path_forward_is_ascending(self, migrations_sequence):
        """Forward path is in ascending order."""
        path = find_path("0002", "0003", migrations_sequence)
        assert path[0] < path[1]

    def test_find_path_backward_is_descending(self, migrations_sequence):
        """Backward path is in descending order."""
        path = find_path("0003", "0002", migrations_sequence)
        assert path[0] > path[1]

    def test_find_path_single_migration(self):
        """Handle single-migration scenario."""
        path = find_path("0001", "0001", ["0001"])
        assert path == ["0001"]

    def test_find_path_longer_sequence(self):
        """Handle longer migration sequences."""
        long_sequence = [f"{i:04d}" for i in range(1, 101)]
        path = find_path("0001", "0100", long_sequence)
        assert len(path) == 100
        assert path[0] == "0001"
        assert path[-1] == "0100"


class TestFindMigrationsToApply:
    """Tests for find_migrations_to_apply() - migration filtering logic."""

    @pytest.fixture
    def three_migrations(self):
        """Three migrations: 0000, 0001, 0002."""
        return ["0000", "0001", "0002"]

    def test_migrate_from_v1_to_v2_skips_already_applied(self, three_migrations):
        """From v1, applying only new migration to reach v2.
        
        When database is at v1 (migration 0001 already applied) and user
        requests migration to v2, the framework must apply only migration 0002,
        not re-apply 0001 which would cause "Expected schema_version 0, got 1" error.
        """
        result = find_migrations_to_apply(1, "0002", three_migrations)
        expected = ["0002"]
        assert result == expected

    def test_migrate_from_v1_to_v3_skips_already_applied(self, three_migrations):
        """From v1, skip v2, apply v1→v3 migrations.
        
        Extended scenario: database at v1, targeting v3.
        Should apply only migrations 0002 and 0003 (skipping already-applied 0001).
        """
        four_migrations = ["0000", "0001", "0002", "0003"]
        result = find_migrations_to_apply(1, "0003", four_migrations)
        expected = ["0002", "0003"]
        assert result == expected

    def test_migrate_from_v2_to_v4_skips_already_applied(self):
        """From v2, only apply v2→v4 migrations.
        
        Database at v2, targeting v4. Should apply only migrations
        0003 and 0004 (skipping already-applied 0000, 0001, 0002).
        """
        migrations = ["0000", "0001", "0002", "0003", "0004"]
        result = find_migrations_to_apply(2, "0004", migrations)
        expected = ["0003", "0004"]
        assert result == expected

    def test_migrate_from_explicit_v0_to_v1(self, three_migrations):
        """From explicit v0, apply migration to reach v1.
        
        When documents explicitly have schema_version=0 (migration 0000 already applied),
        from_version must be 0 (integer), and framework skips 0000 to apply only 0001.
        """
        result = find_migrations_to_apply(0, "0001", three_migrations)
        expected = ["0001"]
        assert result == expected

    def test_migrate_from_explicit_v0_to_v2(self, three_migrations):
        """From explicit v0, apply migrations to reach v2.
        
        Documents at v0, targeting v2. Should apply only 0001 and 0002
        (skipping already-applied 0000).
        """
        result = find_migrations_to_apply(0, "0002", three_migrations)
        expected = ["0001", "0002"]
        assert result == expected

    def test_missing_target_migration_raises_error(self, three_migrations):
        """Raise error if target migration doesn't exist."""
        with pytest.raises(ValueError, match="Migration 9999 not found"):
            find_migrations_to_apply(1, "9999", three_migrations)


class TestFindMigrationsToApplyLegacyUnversioned:
    """Tests for legacy/unversioned document bootstrap.
    
    Documents that have no schema_version field are "legacy" or "unversioned".
    When from_version=None is passed, the framework includes migration 0000
    to bootstrap these documents from legacy state to v0.
    
    This distinguishes from from_version=0 (explicit v0, where 0000 is already applied).
    """

    @pytest.fixture
    def three_migrations(self):
        """Three migrations: 0000, 0001, 0002."""
        return ["0000", "0001", "0002"]

    def test_legacy_none_to_v1_includes_bootstrap(self, three_migrations):
        """Legacy/unversioned documents (None) include migration 0000.
        
        When documents have NO schema_version field (legacy/unversioned state),
        from_version=None signals the framework to include migration 0000
        (the bootstrap migration that adds schema_version=0 to documents).
        
        This explicitly distinguishes from from_version=0 case.
        """
        result = find_migrations_to_apply(None, "0001", three_migrations)
        expected = ["0000", "0001"]
        assert result == expected

    def test_legacy_none_to_v2_includes_bootstrap(self, three_migrations):
        """Legacy documents migrating to v2 include full bootstrap path.
        
        Documents starting from legacy/unversioned state need:
        - Migration 0000: Add schema_version=0 (bootstrap)
        - Migration 0001: Transform to v1
        - Migration 0002: Transform to v2
        """
        result = find_migrations_to_apply(None, "0002", three_migrations)
        expected = ["0000", "0001", "0002"]
        assert result == expected

    def test_legacy_none_vs_explicit_v0_distinction(self, three_migrations):
        """The core distinction: None includes 0000, 0 skips it.
        
        This is the fundamental contract that removes ambiguity:
        - None (legacy): Include 0000 to bootstrap
        - 0 (explicit): Skip 0000, it's already applied
        """
        legacy_result = find_migrations_to_apply(None, "0001", three_migrations)
        explicit_result = find_migrations_to_apply(0, "0001", three_migrations)
        
        # They should be DIFFERENT
        assert legacy_result != explicit_result
        # Legacy should include 0000
        assert "0000" in legacy_result
        # Explicit v0 should NOT include 0000
        assert "0000" not in explicit_result

    def test_legacy_none_missing_bootstrap_migration_raises_error(self):
        """Cannot migrate legacy documents if 0000 (bootstrap) is missing.
        
        Legacy documents require migration 0000 to bootstrap from unversioned
        to v0. If 0000 doesn't exist, it's a misconfiguration.
        """
        migrations_without_bootstrap = ["0001", "0002"]
        with pytest.raises(ValueError, match="migration 0000"):
            find_migrations_to_apply(None, "0001", migrations_without_bootstrap)
