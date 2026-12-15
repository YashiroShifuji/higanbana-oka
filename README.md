# The Higanbana «Oka» – FC-Seite

Fan-Seite der Final Fantasy XIV Free Company **The Higanbana «Oka»** (Shiva [Light]).
Live: https://yashiroshifuji.github.io/higanbana-oka/

Reines HTML/CSS/JavaScript – kein Build-Schritt. Jede Änderung, die auf `main` gepusht wird, ist nach ca. 1 Minute live (GitHub Pages).

## Aufbau

| Pfad | Inhalt |
|---|---|
| `index.html` | Alle Texte der Seite (Hero, Über uns, Werte, Angebot, Regeln, Gildenleitung, Rangsystem, Steckbrief, Mitglieder, Mounts, Mitmachen, Footer) |
| `css/style.css` | Design (Farben stehen oben als CSS-Variablen: Nachtviolett, Kirschrosa, Spinnenlilien-Rot) |
| `js/config.js` | **Einstellungen:** Discord-Einladungslink (`DISCORD_INVITE`) und Banner (`BANNER_URL`) |
| `js/main.js` | Navigation, Blütenblätter, Mitgliederliste und Mount-Tabelle |
| `data/members.csv` | Mitgliederliste (Name, Rang, Lodestone-Link) – Quelle für `data/members.json` |
| `data/members.json` | Wird von `tools/update_mounts.py` aus der CSV erzeugt |
| `data/mounts.json` | Schnappschuss der Google-Tabelle „The Higanbana Mount Liste“ |
| `tools/update_mounts.py` | Aktualisiert `data/mounts.json` und `data/members.json` |
| `assets/` | Wappen, Favicons, Banner, `mounts/` (Mount-Bilder) |
| `data/mount_images_overrides.json` | Manuelle Namens-Zuordnungen für Mount-Bilder |
| `data/mount_images_cache.json` | Gefundene Mount-IDs (wird vom Skript gepflegt) |

## Mounts aktualisieren

Die Mount-Liste wird **nur gelesen** (öffentlicher CSV-Export der Tabelle, kein Login nötig):

```bash
python3 tools/update_mounts.py
git add data && git commit -m "Mounts aktualisiert" && git push
```

Übernommen werden die Tabs ARR, Heavensward, Stormblood, Shadowbringers, Endwalker, Dawntrail und Savage Mounts.
Spalten ohne Überschrift sowie die Tabs FATE, Evercold, Blau Magier und Sitzplätze werden übersprungen.
Das Datum „Stand“ auf der Seite ist der Tag, an dem das Skript lief.

## Mount-Bilder

Jedes Mount bekommt automatisch sein Icon (`assets/mounts/<id>.webp`, 80×80) und, wenn vorhanden, ein großes Bild (`<id>-lg.webp`), das beim Antippen/Hovern im Tabellenkopf erscheint.
`tools/update_mounts.py` sucht dazu den Namen aus der Tabelle **exakt** im deutschen Mount-Datenblatt des Spiels (XIVAPI); große Bilder kommen von FFXIV Collect.
Gibt es keinen eindeutigen Treffer, zeigt die Seite einen Platzhalter ✿ – nie ein geratenes Bild. Das Skript listet solche Mounts am Ende auf.

- Schreibt sich ein Mount in der Tabelle anders als im Spiel, in `data/mount_images_overrides.json` eintragen:
  `"Name in der Tabelle": "Name im Spiel"`, `{"id": 123}` (feste Mount-ID) oder `null` (bewusst kein Bild).
- `data/mount_images_cache.json` merkt sich die Zuordnungen; vorhandene Bilder werden nicht neu geladen.

## Mitglieder ändern

`data/members.csv` bearbeiten (Reihenfolge der Ränge: Shinzui, Kensei, Tsukikage, Hanabira, Wakaba, Yokai, Yurei) und danach
`python3 tools/update_mounts.py` laufen lassen. Die Namen müssen genau so geschrieben sein wie in der Mount-Tabelle.

## Discord-Link & Banner

- Discord: in `js/config.js` bei `DISCORD_INVITE` den Einladungslink eintragen – dann erscheint im Bereich „Interesse?“ ein Button.
- Banner: Bild als `assets/banner.jpg` hochladen und in `js/config.js` `BANNER_URL: "assets/banner.jpg"` setzen – es wird dann im Hero-Bereich eingeblendet.

## Lokal ansehen

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

---
FINAL FANTASY XIV © SQUARE ENIX CO., LTD. Fan-Seite der FC The Higanbana «Oka», nicht offiziell mit Square Enix verbunden.
