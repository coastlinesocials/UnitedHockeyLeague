"""Writes supabase/migrations/0003_legacy_players.sql from src/assets/history.json.
Run again whenever history.json changes, then run the new file in the Supabase SQL Editor."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(os.path.join(ROOT, 'src/assets/history.json'))); P = d['players']
order = {s['id']: i for i, s in enumerate(d['seasons'])}
def q(s): return "'" + s.replace("'", "''") + "'"
def arr(a): return "'{" + ",".join('"' + x.replace('\\', '\\\\').replace('"', '\\"').replace("'", "''") + '"' for x in a) + "}'" if a else "'{}'"
rows = []
for k, p in P.items():
    seas = sorted(set(r[0] for r in p.get('s', [])) | set(r[0] for r in p.get('st', [])), key=lambda x: order.get(x, 99))
    last = None
    if p.get('s'): last = sorted(p['s'], key=lambda r: order.get(r[0], 99))[-1][1]
    elif p.get('st'): last = sorted(p['st'], key=lambda r: order.get(r[0], 99))[-1][2]
    aka = [a for a in (p.get('aka') or []) if a and a != p['n']]
    rows.append(f"({q(k)},{q(p['n'])},{arr(aka)},{arr(seas)},{q(last) if last else 'null'})")
out = ["-- UHL database, part 3: every player from Seasons 1 to 8 (generated from history.json by tools/build_legacy_sql.py)",
       "-- Run after 0002. Safe to run again: existing rows are updated, links to accounts are kept.", ""]
for i in range(0, len(rows), 500):
    out.append("insert into public.legacy_players (id, name, aka, seasons, last_team) values\n" + ",\n".join(rows[i:i + 500]) +
               "\non conflict (id) do update set name = excluded.name, aka = excluded.aka, seasons = excluded.seasons, last_team = excluded.last_team;\n")
open(os.path.join(ROOT, 'supabase/migrations/0003_legacy_players.sql'), 'w').write("\n".join(out))
print(len(rows), 'players')
