"""Models must mirror database/migrations/ 002 + 003 + 005 + 006 + 007 + 009 + 010 + 011 + 012
+ 013 + 015 + 016 + 017 + 018 (no database needed).

If you change the SQL, change the model too (and the other way round).
"""

import re
from pathlib import Path

import pytest
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable
from sqlmodel import SQLModel

import app.v2.models  # noqa: F401  (registers every table on SQLModel.metadata)

MIGRATIONS_DIR = Path(__file__).parents[4] / "database" / "migrations"
# 001_base.sql is the old V2 baseline; the models start at 002.
MIGRATIONS = [
    MIGRATIONS_DIR / "002_lecturer_profile.sql",
    MIGRATIONS_DIR / "003_faculty_workload.sql",
    MIGRATIONS_DIR / "005_verification.sql",
    MIGRATIONS_DIR / "006_audit_log.sql",
    MIGRATIONS_DIR / "007_entry_publication.sql",
    MIGRATIONS_DIR / "009_publication_evidence.sql",
    MIGRATIONS_DIR / "010_staff_drafted_entries.sql",
    MIGRATIONS_DIR / "011_reviewer_assignment.sql",
    MIGRATIONS_DIR / "012_reviewer_assignment_round.sql",
    MIGRATIONS_DIR / "013_user_role.sql",
    MIGRATIONS_DIR / "015_reviewer_workflow.sql",
    MIGRATIONS_DIR / "016_teaching_offering.sql",
    MIGRATIONS_DIR / "017_teaching_offering_schedule.sql",
    MIGRATIONS_DIR / "018_staff_account.sql",
]


def migration_sql() -> str:
    return "\n".join(path.read_text() for path in MIGRATIONS)


def columns_in_migration() -> dict[str, set[str]]:
    sql = migration_sql()
    tables: dict[str, set[str]] = {}
    for name, body in re.findall(r'CREATE TABLE "(\w+)" \((.*?)\n\);', sql, flags=re.S):
        tables[name] = set(re.findall(r'^\s*"(\w+)"', body, flags=re.M))
    for name, column in re.findall(r'ALTER TABLE "(\w+)" ADD COLUMN "(\w+)"', sql):
        tables[name].add(column)
    return tables


def enums_in_migration() -> dict[str, list[str]]:
    sql = migration_sql()
    enums = {
        name: re.findall(r"'(\w+)'", values)
        for name, values in re.findall(r'CREATE TYPE "(\w+)" AS ENUM \((.*?)\);', sql, flags=re.S)
    }
    # ALTER TYPE ... ADD VALUE appends, in file order
    for name, value in re.findall(
        r'ALTER TYPE "(\w+)" ADD VALUE(?: IF NOT EXISTS)? \'(\w+)\'', sql
    ):
        enums[name].append(value)
    return enums


def columns_in_models() -> dict[str, set[str]]:
    return {name: set(table.columns.keys()) for name, table in SQLModel.metadata.tables.items()}


def enums_in_models() -> dict[str, list[str]]:
    return {
        column.type.name: list(column.type.enums)
        for table in SQLModel.metadata.tables.values()
        for column in table.columns
        if isinstance(column.type, sa.Enum)
    }


def test_models_have_the_same_tables_and_columns_as_the_migration() -> None:
    assert columns_in_models() == columns_in_migration()


def test_models_have_the_same_enum_types_and_values_as_the_migration() -> None:
    assert enums_in_models() == enums_in_migration()


@pytest.mark.parametrize("table_name", sorted(columns_in_migration()))
def test_table_compiles_for_postgresql(table_name: str) -> None:
    table = SQLModel.metadata.tables[table_name]

    ddl = str(CreateTable(table).compile(dialect=postgresql.dialect()))

    assert ddl.startswith(f"\nCREATE TABLE {table_name}")
