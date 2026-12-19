"""Clean one room's data, preserving the database schema, then apply its seed.

Usage:
  python deploy/reset_db.py <env-file-with-DATABASE_URL> --room XMAS26

The script makes a custom-format pg_dump first. It deletes only the selected
room row; configured ON DELETE CASCADE constraints remove that room's records.
Schema, extensions, and other rooms remain in place.
"""
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
import json

import psycopg2

ROOT = Path(__file__).resolve().parent.parent


def read_database_url(env_file: str) -> str:
    for line in Path(env_file).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit(f"DATABASE_URL not found in {env_file}")


def verify_neon_backup_branch(branch_id: str) -> None:
    key_path = Path(os.environ.get("LOCALAPPDATA", "")) / "xmas-deploy" / "neon.key"
    if not key_path.is_file():
        raise SystemExit("Neon API key file missing; database was not changed")
    key = key_path.read_text(encoding="utf-8").strip()
    if "=" in key:
        key = key.split("=", 1)[1].strip().strip('"')
    request = Request(
        f"https://console.neon.tech/api/v2/projects/holy-silence-43842634/branches/{branch_id}",
        headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
    )
    try:
        with urlopen(request, timeout=20) as response:
            branch = json.load(response).get("branch", {})
    except Exception as exc:
        raise SystemExit(f"Neon backup branch could not be verified; database was not changed: {exc}") from exc
    if branch.get("current_state") != "ready" or not branch.get("name", "").startswith("pre-mock-clean-"):
        raise SystemExit("Neon backup branch is not a ready pre-mock-clean snapshot; database was not changed")
    print(f"[backup] verified Neon snapshot branch {branch['name']} ({branch_id})")


def main() -> None:
    if len(sys.argv) < 2 or "--room" not in sys.argv:
        raise SystemExit("usage: python deploy/reset_db.py <env-file> --room XMAS26 [--backup <dump-file> | --neon-backup-branch <branch-id>]")
    env_file = sys.argv[1]
    room_code = sys.argv[sys.argv.index("--room") + 1].strip().upper()
    if not room_code or not room_code.isalnum() or len(room_code) > 16:
        raise SystemExit("invalid room code")

    url = read_database_url(env_file)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_file = (
        Path(sys.argv[sys.argv.index("--backup") + 1]).resolve()
        if "--backup" in sys.argv
        else Path(env_file).resolve().parent / f"xmas-pre-clean-{stamp}.dump"
    )
    if "--neon-backup-branch" in sys.argv:
        verify_neon_backup_branch(sys.argv[sys.argv.index("--neon-backup-branch") + 1])
    else:
        backup_file.parent.mkdir(parents=True, exist_ok=True)
        pg_dump = os.environ.get("PG_DUMP", "pg_dump")
        print(f"[backup] writing full database dump to {backup_file}")
        try:
            with backup_file.open("wb") as output:
                subprocess.run(
                    [pg_dump, "--format=custom", "--no-password", "--dbname", url],
                    stdout=output,
                    check=True,
                )
        except (OSError, subprocess.CalledProcessError) as exc:
            backup_file.unlink(missing_ok=True)
            raise SystemExit(f"[backup] failed; database was not changed: {exc}") from exc
        if backup_file.stat().st_size < 100:
            backup_file.unlink(missing_ok=True)
            raise SystemExit("[backup] dump is unexpectedly small; database was not changed")
        print(f"[backup] complete ({backup_file.stat().st_size} bytes)")

    seed_file = ROOT / "sql" / "seed_prod.sql"
    seed_sql = seed_file.read_text(encoding="utf-8")
    seed_sql = seed_sql.removeprefix("-- =============================================================================")
    # Seed is a fixed, reviewed XMAS26 dataset with its own transaction wrapper.
    # Remove that wrapper so room deletion and reseeding commit atomically.
    seed_sql = seed_sql.replace("BEGIN;", "", 1)
    seed_sql = seed_sql.rsplit("COMMIT;", 1)[0]
    if room_code != "XMAS26":
        raise SystemExit("the checked-in production seed only supports XMAS26")

    conn = psycopg2.connect(url + ("&" if "?" in url else "?") + "sslmode=require")
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT room_id FROM tbl_rooms WHERE room_code = %s", (room_code,))
                room_row = cur.fetchone()
                if room_row:
                    room_id = room_row[0]
                    # RESTRICT foreign keys from gift draws and boxes to participants
                    # block the room cascade, so remove those rows first.
                    cur.execute(
                        "DELETE FROM tbl_gift_draws WHERE batch_id IN "
                        "(SELECT batch_id FROM tbl_gift_draw_batches WHERE room_id = %s)",
                        (room_id,),
                    )
                    cur.execute("DELETE FROM tbl_gift_boxes WHERE room_id = %s", (room_id,))
                cur.execute("DELETE FROM tbl_rooms WHERE room_code = %s", (room_code,))
                print(f"[clean] removed {cur.rowcount} existing room row(s) for {room_code}")
                cur.execute(seed_sql)
                cur.execute(
                    "SELECT (SELECT count(*) FROM tbl_rooms WHERE room_code = %s), "
                    "(SELECT count(*) FROM tbl_participants p JOIN tbl_rooms r USING (room_id) WHERE r.room_code = %s AND p.display_name = 'Host')",
                    (room_code, room_code),
                )
                rooms, participants = cur.fetchone()
                if rooms != 1 or participants != 1:
                    raise RuntimeError(f"unexpected seed result: rooms={rooms}, hosts={participants}")
        print(f"[verify] schema preserved; {room_code} seeded with one host and no sample participants")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
