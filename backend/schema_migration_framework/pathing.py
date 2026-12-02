"""Migration path resolution between schema versions.

Finds transformation path (sequence of migrations) to go from current version
to target migration. Handles version type conversion (int or str) and filters
the path to return only migrations that need applying.
"""

from schema_migration_framework.loader import migration_number_to_version


def find_path(
    from_number: str, to_number: str, available_migrations: list[str]
) -> list[str]:
    """Find transformation path between two migration numbers (pure path finding).

    Args:
        from_number: Starting migration number (e.g., "0001").
        to_number: Target migration number (e.g., "0003").
        available_migrations: Sorted list of all available migration numbers.

    Returns:
        Sorted list of migration numbers representing the path.
        For forward: ascending order (0001, 0002, 0003).
        For backward: descending order (0003, 0002, 0001).

    Raises:
        ValueError: If from_number or to_number not found in available migrations.
    """
    if from_number not in available_migrations:
        raise ValueError(
            f"Migration {from_number} not found in available migrations. "
            f"Available: {available_migrations}"
        )

    if to_number not in available_migrations:
        raise ValueError(
            f"Migration {to_number} not found in available migrations. "
            f"Available: {available_migrations}"
        )

    from_idx = available_migrations.index(from_number)
    to_idx = available_migrations.index(to_number)

    if from_idx < to_idx:
        # Forward path: ascending sequence
        return available_migrations[from_idx : to_idx + 1]
    elif from_idx > to_idx:
        # Backward path: descending sequence
        return available_migrations[to_idx : from_idx + 1][::-1]
    else:
        # Same position (from == to)
        return [from_number]


def find_migrations_to_apply(
    from_version: int | None,
    to_migration_number: str,
    available_migrations: list[str],
) -> list[str]:
    """Find migrations to apply from current version to target.

    Handles version-to-migration lookup and filters path to return only
    migrations that need to be applied (skips any already applied).

    Args:
        from_version: Current schema version as either:
            - None: Document is unversioned/legacy (no schema_version field yet)
            - 0: Document is explicitly at v0 (migration 0000 already applied)
            - 1+: Document is at that integer version
        to_migration_number: Target migration number (e.g., "0003").
        available_migrations: Sorted list of all available migration numbers.

    Returns:
        Filtered list of migration numbers ready to apply.
        - For None (legacy/unversioned): Include all migrations starting from 0000
        - For v0+: Skip all migrations that produce version <= current version

    Raises:
        ValueError: If from_version cannot be resolved or to_migration_number not found.
    """
    # Handle legacy/unversioned case (None)
    if from_version is None:
        # Legacy documents need migration 0000 as the bridge to v0
        if "0000" not in available_migrations:
            raise ValueError(
                "Cannot migrate legacy/unversioned documents: migration 0000 (bootstrap) not found. "
                "Create '0000_initial.py' as the bridge from legacy to v0."
            )
        # Start from 0000 for legacy documents
        start_migration = "0000"
        from_version_normalized = -1  # Sentinel: include 0000
    else:
        # Integer version case: find the migration that produced this version
        from_version_normalized = from_version
        try:
            start_migration = next(
                m
                for m in available_migrations
                if migration_number_to_version(m) == from_version
            )
        except StopIteration:
            raise ValueError(
                f"Cannot find migration for current version {from_version}. "
                f"Available migrations: {', '.join(available_migrations)}"
            )

    # Find path from current migration to target
    full_path = find_path(start_migration, to_migration_number, available_migrations)

    # Filter path: skip migrations that produce version <= current version
    # For integer versions (v0+): skip first migration (already applied)
    # For legacy (None): include all migrations starting from 0000
    if from_version_normalized >= 0:
        # Integer version: skip the first (which produces the current state)
        return full_path[1:]
    else:
        # Legacy case: include all migrations
        return full_path

    return full_path
