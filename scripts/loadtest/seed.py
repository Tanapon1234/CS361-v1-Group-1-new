"""Seed or remove load-test data (V6, #319, #419).

Every row is reachable from a lecturer whose email ends with @loadtest.invalid, so
`cleanup` removes exactly what `seed` made and never touches real data.

Local or any PostgreSQL you can reach:

  cd backend
  uv run python ../scripts/loadtest/seed.py seed    --database-url postgresql://postgres:local@127.0.0.1:5434/cs361_perf
  uv run python ../scripts/loadtest/seed.py cleanup --database-url ...

Aurora on AWS (private subnets, so through the RDS Data API; needs AWS credentials):

  uv run python ../scripts/loadtest/seed.py seed --cluster-arn <arn> --secret-arn <arn> \
      --database cs361v2 --year-from 2566 --year-to 2568

Only years that already have an evaluation round get sheets. Only point this at a
development or test database.
"""

from __future__ import annotations

import argparse
import re
import time

DOMAIN = "@loadtest.invalid"

# :name parameters; converted to %(name)s for psycopg
SEED_SQL = """
WITH new_lecturers AS (
  INSERT INTO lecturer (name_th, email, rank, is_active, department_id)
  SELECT 'ทดสอบ ' || lpad(n::text, 4, '0'), 'loadtest-' || lpad(n::text, 4, '0') || :domain,
         'lecturer', true, :department
  FROM generate_series(1, :lecturers) AS n
  RETURNING lecturer_id, email
),
numbered AS (
  SELECT lecturer_id, row_number() OVER (ORDER BY email) AS n FROM new_lecturers
),
-- every 10th lecturer submits nothing, so the report's "missing" list has content
new_submissions AS (
  INSERT INTO submission (round_id, lecturer_id, status, rank_snapshot, department_snapshot,
                          raw_total, capped_total)
  SELECT r.id, n.lecturer_id,
         CASE WHEN n.n <= :accounts AND r.academic_year = :year_to THEN 'draft' ELSE 'submitted' END::submission_status,
         'lecturer', :department, 100, 90
  FROM numbered n
  JOIN evaluation_round r ON r.academic_year BETWEEN :year_from AND :year_to
  WHERE mod(n.n, 10) <> 0
  RETURNING id
)
INSERT INTO submission_category_total (submission_id, category_id, raw_score, capped_score)
SELECT s.id, c.id, 20, 18 FROM new_submissions s CROSS JOIN rubric_category c
"""

CLEANUP_SQL = [
    "DELETE FROM submission_category_total WHERE submission_id IN (SELECT s.id FROM submission s "
    "JOIN lecturer l USING (lecturer_id) WHERE l.email LIKE :like)",
    "DELETE FROM submission_entry WHERE submission_id IN (SELECT s.id FROM submission s "
    "JOIN lecturer l USING (lecturer_id) WHERE l.email LIKE :like)",
    "DELETE FROM submission WHERE lecturer_id IN (SELECT lecturer_id FROM lecturer WHERE email LIKE :like)",
    "DELETE FROM lecturer WHERE email LIKE :like",
]

COUNT_SQL = (
    "SELECT (SELECT count(*) FROM lecturer WHERE email LIKE :like), "
    "(SELECT count(*) FROM submission), (SELECT count(*) FROM submission_category_total)"
)

_PARAM = re.compile(r"(?<!:):(\w+)")


class Psycopg:
    def __init__(self, url: str) -> None:
        import psycopg

        self.conn = psycopg.connect(url.replace("postgresql+psycopg://", "postgresql://"), autocommit=True)

    def run(self, sql: str, params: dict) -> list[tuple]:
        cursor = self.conn.execute(_PARAM.sub(r"%(\1)s", sql), params)
        return cursor.fetchall() if cursor.description else []


class DataApi:
    def __init__(self, cluster_arn: str, secret_arn: str, database: str, region: str) -> None:
        import boto3

        self.client = boto3.client("rds-data", region_name=region)
        self.target = {"resourceArn": cluster_arn, "secretArn": secret_arn, "database": database}
        for attempt in range(20):  # an auto-paused cluster needs a while to resume
            try:
                self.run("SELECT 1", {})
                return
            except self.client.exceptions.DatabaseResumingException:
                if attempt == 19:
                    raise
                print("Aurora is resuming, waiting ...", flush=True)
                time.sleep(10)

    def run(self, sql: str, params: dict) -> list[tuple]:
        parameters = [
            {"name": name, "value": {"longValue": value} if isinstance(value, int) else {"stringValue": value}}
            for name, value in params.items()
            if f":{name}" in sql
        ]
        result = self.client.execute_statement(**self.target, sql=sql, parameters=parameters)
        return [tuple(next(iter(field.values())) for field in record) for record in result.get("records", [])]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("action", choices=["seed", "cleanup"])
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--database-url")
    target.add_argument("--cluster-arn", help="Aurora cluster ARN (RDS Data API)")
    parser.add_argument("--secret-arn", help="Secrets Manager ARN of the DB credential (with --cluster-arn)")
    parser.add_argument("--database", default="cs361v2")
    parser.add_argument("--region", default="ap-southeast-1")
    parser.add_argument("--lecturers", type=int, default=400)
    parser.add_argument("--department", type=int, default=1)
    parser.add_argument("--year-from", type=int, default=2568)
    parser.add_argument("--year-to", type=int, default=2572)
    parser.add_argument("--accounts", type=int, default=10, help="first N lecturers get a draft sheet in the last year, for write tests")
    args = parser.parse_args()
    if args.cluster_arn and not args.secret_arn:
        parser.error("--secret-arn is required with --cluster-arn")

    db = (
        Psycopg(args.database_url)
        if args.database_url
        else DataApi(args.cluster_arn, args.secret_arn, args.database, args.region)
    )
    like = {"like": f"loadtest-%{DOMAIN}"}
    if args.action == "seed":
        exists = db.run("SELECT count(*) FROM lecturer WHERE email LIKE :like", like)[0][0]
        if exists:
            raise SystemExit(f"{exists} load-test lecturers already exist; run cleanup first")
        db.run(
            SEED_SQL,
            {
                "domain": DOMAIN,
                "department": args.department,
                "lecturers": args.lecturers,
                "year_from": args.year_from,
                "year_to": args.year_to,
                "accounts": args.accounts,
            },
        )
    else:
        for statement in CLEANUP_SQL:
            db.run(statement, like)
    total = db.run(COUNT_SQL, like)[0]
    print(f"{args.action} done: load-test lecturers={total[0]}, submissions(all)={total[1]}, category totals(all)={total[2]}")


if __name__ == "__main__":
    main()
