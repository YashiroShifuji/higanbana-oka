#!/usr/bin/env python3
"""Aktualisiert data/mounts.json (und data/members.json) aus der Google-Tabelle
"The Higanbana Mount Liste". Die Tabelle ist per Link lesbar, deshalb reicht der
öffentliche CSV-Export – kein Login nötig. Die Tabelle wird NUR gelesen.

Aufruf:  python3 tools/update_mounts.py
"""
import csv, io, json, os, re, sys, urllib.parse, urllib.request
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


# ---------------------------------------------------------------------------
# Mount-Bilder
# Jedes Mount aus der Tabelle wird über seinen deutschen Namen EXAKT im
# Spiel-Datenblatt "Mount" (XIVAPI v2) gesucht. Nur bei genau einem Treffer
# wird ein Bild gesetzt – sonst bleibt der Platzhalter (lieber kein Bild als ein
# falsches). Abweichende Schreibweisen aus der Tabelle stehen in
# data/mount_images_overrides.json:
#   "Name in der Tabelle": "Name im Spiel"     -> anderer Suchname
#   "Name in der Tabelle": {"id": 123}           -> feste Mount-ID
#   "Name in der Tabelle": null                  -> bewusst kein Bild
# Gefundene Zuordnungen landen in data/mount_images_cache.json, Bilder in
# assets/mounts/<id>.webp (Icon 80x80) und <id>-lg.webp (großes Bild, falls
# FFXIV Collect eins hat). Vorhandene Dateien werden nicht neu geladen.
# ---------------------------------------------------------------------------
XIVAPI = "https://v2.xivapi.com/api"
MOUNT_DIR = os.path.join(ROOT, "assets", "mounts")
OVERRIDES = os.path.join(DATA, "mount_images_overrides.json")
CACHE = os.path.join(DATA, "mount_images_cache.json")


def http_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "higanbana-site/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def http_bytes(url):
    req = urllib.request.Request(url, headers={"User-Agent": "higanbana-site/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def xivapi_mount_by_name(name):
    q = urllib.parse.urlencode({"sheets": "Mount", "query": 'Singular="%s"' % name.replace('"', ''),
                                "language": "de", "fields": "Singular,Icon", "limit": "5"})
    res = http_json(f"{XIVAPI}/search?{q}")["results"]
    res = [r for r in res if norm(r["fields"].get("Singular", "")).lower() == name.lower()]
    return res[0] if len(res) == 1 else None


def xivapi_mount_by_id(mid):
    r = http_json(f"{XIVAPI}/sheet/Mount/{mid}?language=de&fields=Singular,Icon")
    return {"row_id": r["row_id"], "fields": r["fields"]}


def save_webp(raw, path, size):
    from PIL import Image
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    im.thumbnail(size, Image.LANCZOS)
    im.save(path, "WEBP", quality=82, method=6)


def attach_images(tabs):
    overrides = load_json(OVERRIDES, {})
    cache = load_json(CACHE, {})
    os.makedirs(MOUNT_DIR, exist_ok=True)
    ffc = None
    unmatched = []
    for tab in tabs:
        for m in tab["mounts"]:
            key = m["name"]
            ov = overrides.get(key, key) if key in overrides else key
            if ov is None:
                unmatched.append(f"{tab['title']}: {key} (bewusst ohne Bild)")
                continue
            entry = cache.get(key)
            want_id = ov.get("id") if isinstance(ov, dict) else None
            want_name = ov if isinstance(ov, str) else None
            stale = entry is None or (want_id and entry["id"] != want_id) or (want_name and entry["name_de"] != want_name)
            if stale:
                try:
                    hit = xivapi_mount_by_id(want_id) if want_id else xivapi_mount_by_name(want_name)
                except Exception as e:  # Netzwerkfehler: alten Stand behalten
                    print(f"  Warnung: Suche nach {key!r} fehlgeschlagen: {e}", file=sys.stderr)
                    hit = None
                if not hit:
                    unmatched.append(f"{tab['title']}: {key}")
                    continue
                entry = {"id": hit["row_id"], "name_de": hit["fields"]["Singular"],
                         "icon": hit["fields"]["Icon"]["path_hr1"]}
                cache[key] = entry
            mid = entry["id"]
            icon_file = os.path.join(MOUNT_DIR, f"{mid}.webp")
            lg_file = os.path.join(MOUNT_DIR, f"{mid}-lg.webp")
            try:
                if not os.path.exists(icon_file):
                    raw = http_bytes(f"{XIVAPI}/asset?" + urllib.parse.urlencode({"path": entry["icon"], "format": "png"}))
                    save_webp(raw, icon_file, (80, 80))
                if not os.path.exists(lg_file) and not entry.get("no_large"):
                    if ffc is None:
                        ffc = {x["id"]: x for x in http_json("https://ffxivcollect.com/api/mounts?limit=5000")["results"]}
                    fm = ffc.get(mid)
                    if fm and fm.get("image"):
                        save_webp(http_bytes(fm["image"]), lg_file, (320, 320))
                        entry["name_en"] = fm.get("name")
                    else:
                        entry["no_large"] = True
            except Exception as e:
                print(f"  Warnung: Bild für {key!r} nicht geladen: {e}", file=sys.stderr)
            if os.path.exists(icon_file):
                m["id"] = mid
                m["icon"] = f"assets/mounts/{mid}.webp"
                if os.path.exists(lg_file):
                    m["image"] = f"assets/mounts/{mid}-lg.webp"
                if norm(entry["name_de"]) != norm(key):
                    m["gameName"] = entry["name_de"]
            else:
                unmatched.append(f"{tab['title']}: {key}")
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=1, sort_keys=True)
    return unmatched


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
    unmatched = attach_images(out["tabs"])
    total = sum(len(t["mounts"]) for t in out["tabs"])
    print(f"Mount-Bilder: {total - len(unmatched)} / {total}")
    for u in unmatched:
        print("  ohne Bild:", u)
    with open(os.path.join(DATA, "mounts.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    with open(os.path.join(DATA, "members.json"), "w", encoding="utf-8") as f:
        json.dump(members, f, ensure_ascii=False, indent=1)
    print("data/mounts.json und data/members.json geschrieben, Stand", out["updated"])


if __name__ == "__main__":
    main()
