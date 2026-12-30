"""Reconstruct a trusted SQL export in a new private SQLite file."""
import json
import os
from pathlib import Path
import sqlite3
import sys

dump, manifest, output = map(Path, sys.argv[1:])
tables = {
    "teams", "team_players", "quick_sub_pairs", "games",
    "active_game", "pause_toggles", "player_events", "voice_usage",
}
results = json.loads(manifest.read_text())
if len(results) != 1 or not results[0]["success"]:
    raise ValueError("Invalid sequence export")
sequences = {row["name"]: int(row["seq"]) for row in results[0]["results"]}
os.close(os.open(output, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
db = sqlite3.connect(output)
try:
    db.executescript(dump.read_text())
    with db:
        for table in sorted(tables):
            maximum = db.execute(f"SELECT max(id) FROM {table}").fetchone()[0]
            if maximum is not None and sequences.get(table, -1) < maximum:
                raise ValueError(f"Missing or stale sequence for {table}")
            db.execute("DELETE FROM sqlite_sequence WHERE name=?", (table,))
            if table in sequences:
                db.execute("INSERT INTO sqlite_sequence VALUES (?, ?)",
                           (table, sequences[table]))
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Foreign key violations in export")
finally:
    db.close()
