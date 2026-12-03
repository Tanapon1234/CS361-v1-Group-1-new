"""The Data API takes one statement per call, so migrations are split client-side."""

import pytest

from scripts import apply_migrations
from scripts.apply_migrations import migration_files, pending_files, seed_files, split_statements


def test_splits_on_semicolons_outside_quotes_and_comments() -> None:
    sql = """
    BEGIN;
    -- a comment; with a semicolon
    CREATE TABLE a (note text DEFAULT 'x;y', other text DEFAULT 'it''s; fine');
    /* block; comment */ INSERT INTO a VALUES ('1');
    COMMIT;
    """

    assert split_statements(sql) == [
        "CREATE TABLE a (note text DEFAULT 'x;y', other text DEFAULT 'it''s; fine')",
        "INSERT INTO a VALUES ('1')",
    ]


def test_keeps_a_dollar_quoted_function_body_whole() -> None:
    sql = """
    CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER t BEFORE INSERT ON a FOR EACH ROW EXECUTE FUNCTION f();
    """

    statements = split_statements(sql)

    assert len(statements) == 2
    assert statements[0].endswith("$$")
    assert "RETURN OLD; END IF;" in statements[0]


@pytest.mark.parametrize("path", [*migration_files(), *seed_files()], ids=lambda path: path.stem)
def test_every_migration_splits_into_complete_statements(path) -> None:
    statements = split_statements(path.read_text(encoding="utf-8"))

    assert statements
    for statement in statements:
        assert statement.upper() not in {"BEGIN", "COMMIT"}
        assert statement.count("$$") % 2 == 0


def test_seeds_run_after_migrations_only_when_asked() -> None:
    migrations = [path.stem for path in migration_files()]

    without = [version for version, _ in pending_files(set(), seeds=False)]
    with_seeds = [version for version, _ in pending_files(set(), seeds=True)]

    assert without == migrations
    assert with_seeds[: len(migrations)] == migrations
    assert with_seeds[len(migrations) :] == [f"seed/{path.stem}" for path in seed_files()]


def test_applied_seeds_are_not_run_again() -> None:
    applied = {path.stem for path in migration_files()} | {
        f"seed/{path.stem}" for path in seed_files()
    }

    assert pending_files(applied, seeds=True) == []


def test_data_api_waits_for_a_paused_cluster(monkeypatch) -> None:
    class Resuming(Exception):
        pass

    calls = []

    class Client:
        exceptions = type("Exceptions", (), {"DatabaseResumingException": Resuming})

        def execute_statement(self, **kwargs):
            calls.append(kwargs["sql"])
            if len(calls) < 3:
                raise Resuming

    monkeypatch.setattr(apply_migrations.time, "sleep", lambda _: None)
    runner = apply_migrations.DataApiRunner.__new__(apply_migrations.DataApiRunner)
    runner.client = Client()
    runner.target = {}
    runner._wake()
    assert calls == ["SELECT 1"] * 3
