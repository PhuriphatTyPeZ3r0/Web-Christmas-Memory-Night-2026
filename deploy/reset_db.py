"""Reset a Neon PostgreSQL database and apply schema + seed SQL.

Usage:
  python deploy/reset_db.py <env-file-with-DATABASE_URL> [--seed sql/seed_prod.sql]

Drops everything in the public schema, then runs:
  sql/001_christmas_memory_neon_rbac_v5.sql
  sql/seed_prod.sql (or --seed <file>)
"""
import os
import sys
from pathlib import Path

import psycopg2

ROOT = Path(__file__).resolve().parent.parent


def read_database_url(env_file: str) -> str:
    for line in Path(env_file).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit(f"DATABASE_URL not found in {env_file}")


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("usage: python deploy/reset_db.py <env-file> [--seed <sql-file>]")
    env_file = sys.argv[1]
    seed_file = ROOT / "sql" / "seed_prod.sql"
    if "--seed" in sys.argv:
        seed_file = Path(sys.argv[sys.argv.index("--seed") + 1]).resolve()

    url = read_database_url(env_file)
    migration = ROOT / "sql" / "001_christmas_memory_neon_rbac_v5.sql"

    conn = psycopg2.connect(url + ("&" if "?" in url else "?") + "sslmode=require")
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            print("[reset] drop schema public cascade")
            cur.execute("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        for label, path in [("migration", migration), ("seed", seed_file)]:
            sql = path.read_text(encoding="utf-8")
            print(f"[{label}] {path.name} ({len(sql)} bytes)")
            with conn.cursor() as cur:
                cur.execute(sql)
            print(f"[{label}] ok")
        with conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
            tables = cur.fetchone()[0]
            cur.execute("SELECT count(*) FROM tbl_participants")
            people = cur.fetchone()[0]
            print(f"[verify] tables={tables} participants={people}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
