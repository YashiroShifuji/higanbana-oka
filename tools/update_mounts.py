#!/usr/bin/env python3
"""Aktualisiert data/mounts.json (und data/members.json) aus der Google-Tabelle
"The Higanbana Mount Liste". Die Tabelle ist per Link lesbar, deshalb reicht der
öffentliche CSV-Export – kein Login nötig. Die Tabelle wird NUR gelesen.

Aufruf:  python3 tools/update_mounts.py
"""
import csv, io, json, os, re, sys, urllib.request
from datetime import datetime, timezone, timedelta

SHEET_ID = "1g3k_oOTAO7E619G4ygbTmDAFcywBG2Sx0h87qY8f86o"
# (Anzeigename, gid des Tabs) – Reihenfolge = Reihenfolge der Tabs auf der Seite
TABS = [
    ("A Realm Reborn", "ARR", 0),
    ("Heavensward", "HW", 601790208),
    ("Stormblood", "SB", 1980275185),
    ("Shadowbringers", "ShB", 693070721),
    ("Endwalker", "EW", 712627780),
    ("Dawntrail", "DT", 1359730170),
    ("Savage", "Savage", 27895497),
]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")


def fetch_csv(gid):
    url = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={gid}"
    req = urllib.request.Request(url, headers={"User-Agent": "higanbana-site/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return list(csv.reader(io.StringIO(r.read().decode("utf-8"))))


def load_members():
    with open(os.path.join(DATA, "members.csv"), encoding="utf-8") as f:
        return [dict(r) for r in csv.DictReader(f)]


def norm(s):
    return re.sub(r"\s+", " ", (s or "").strip())


def parse_tab(rows, member_names):
    # Zeile mit "Name:" in Spalte B finden – die Überschriften stehen direkt darüber
    name_row = next(i for i, r in enumerate(rows) if len(r) > 1 and norm(r[1]).startswith("Name"))
    header = rows[name_row - 1]
    # Falls darüber eine "Statistik"-Zeile steht, liegt die Überschrift noch eine Zeile höher
    if len(header) > 1 and norm(header[1]).lower().startswith("statistik"):
        header = rows[name_row - 2]
    member_rows = {}
    # Nur den ersten zusammenhängenden Mitgliederblock lesen (darunter liegen Hilfstabellen für Diagramme)
    for r in rows[name_row + 1:]:
        n = norm(r[1]) if len(r) > 1 else ""
        if not n:
            if member_rows:
                break
            continue
        if n in member_names and n not in member_rows:
            member_rows[n] = r
    mounts = []
    for col, h in enumerate(header):
        h = norm(h)
        if col < 2 or not h:
            continue  # Spalten ohne Überschrift werden übersprungen
        vals = [mr[col].strip().upper() if col < len(mr) else "" for mr in member_rows.values()]
        if not any(v in ("TRUE", "FALSE") for v in vals):
            continue  # keine Häkchen-Spalte (z. B. "8 / 8"-Zähler)
        name, _, source = h.partition(" / ")
        owners = [m for m, mr in member_rows.items() if col < len(mr) and mr[col].strip().upper() == "TRUE"]
        mounts.append({"name": norm(name), "source": norm(source), "owners": owners})
    return mounts, list(member_rows)


def main():
    members = load_members()
    names = {m["name"] for m in members}
    out = {
        "sheet": f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/edit",
        "updated": datetime.now(timezone(timedelta(hours=1))).strftime("%Y-%m-%d"),
        "memberCount": len(members),
        "tabs": [],
    }
    for title, short, gid in TABS:
        rows = fetch_csv(gid)
        mounts, found = parse_tab(rows, names)
        missing = sorted(names - set(found))
        if missing:
            print(f"[{title}] nicht in der Tabelle gefunden: {', '.join(missing)}", file=sys.stderr)
        out["tabs"].append({"id": short, "title": title, "mounts": mounts})
        print(f"{title}: {len(mounts)} Mounts, {len(found)} Mitglieder")
    with open(os.path.join(DATA, "mounts.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    with open(os.path.join(DATA, "members.json"), "w", encoding="utf-8") as f:
        json.dump(members, f, ensure_ascii=False, indent=1)
    print("data/mounts.json und data/members.json geschrieben, Stand", out["updated"])


if __name__ == "__main__":
    main()
