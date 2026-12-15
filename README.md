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

## Neuigkeiten: FC-News & Der Rote Rabe (PIN-geschützt)

Die Seite \`news/\` zeigt ihre Inhalte erst nach Eingabe der 4-stelligen FC-PIN. Weil GitHub Pages statisch und das Repo
öffentlich ist, liegen im Repo **nur verschlüsselte Dateien**:

| Pfad | Inhalt |
|---|---|
| \`news/index.html\`, \`news/news.js\`, \`css/news.css\` | PIN-Abfrage, Entschlüsselung im Browser (WebCrypto) und Darstellung |
| \`news/data/content.enc\` | verschlüsselte Beitragsliste (Salt, IV, Chiffrat) |
| \`news/data/m/*.bin\` | verschlüsselte Bilder/Videos |
| \`tools/build_news.py\` | baut die verschlüsselten Dateien aus den Klartext-Quellen |

Verfahren: Schlüssel = PBKDF2-SHA256(PIN, zufälliger Salt, 1 000 000 Runden), Verschlüsselung = AES-256-GCM.
Die vielen Runden machen jeden PIN-Versuch langsam. Trotzdem gilt: 4 Ziffern sind kein Tresor – nichts wirklich Privates hochladen.
Nach dem Entsperren merkt sich der Browser den Schlüssel nur für diesen Tab (sessionStorage); „Sperren“ löscht ihn.

### Neuen Beitrag hinzufügen

Die Klartext-Quellen liegen **außerhalb des Repos** in \`../higanbana-news-src/\` (anderer Ort: \`NEWS_SRC=/pfad\`).
Bilder/Videos dort ablegen und \`content.json\` ergänzen – neue News **oben** in \`news\` eintragen (der erste Eintrag gilt als „Neueste“):

\`\`\`json
{
  "news": [
    {
      "id": "update-2026-12-22",
      "title": "Titel des Beitrags",
      "date": "2026-12-22",
      "text": "Kurzer Text unter dem Bild/Video.",
      "media": [
        { "type": "image",   "file": "bild.jpg",  "alt": "Beschreibung des Bildes" },
        { "type": "video",   "file": "update.mp4", "poster": "vorschau.jpg" },
        { "type": "youtube", "id": "dQw4w9WgXcQ", "title": "Update-Video" }
      ]
    }
  ],
  "rabe": [
    { "id": "ausgabe-02", "title": "Ausgabe 02", "subtitle": "Datum in Eorzea", "text": "…",
      "media": [ { "type": "image", "file": "roter-rabe-ausgabe-02.jpg", "alt": "…" } ] }
  ]
}
\`\`\`

- \`date\` ist optional (Format JJJJ-MM-TT); ohne Datum wird keins angezeigt.
- \`image\`: wird verkleinert (max. 2000 px), als WebP verschlüsselt; Klick öffnet die Großansicht mit Zoom.
- \`video\`: eigene Videodatei (mp4/webm), wird komplett verschlüsselt – kurz halten (GitHub erlaubt max. 100 MB pro Datei, besser < 25 MB).
- \`youtube\`: Video auf YouTube **„nicht gelistet“** hochladen; nur die ID steht (verschlüsselt) in der Liste.
  Hinweis: Wer den YouTube-Link kennt, kann das Video auch ohne PIN ansehen.

Danach bauen und veröffentlichen (die PIN kommt aus der Umgebungsvariable, nie in eine Datei schreiben):

\`\`\`bash
FC_NEWS_PIN=…  python3 tools/build_news.py
git add news && git commit -m "Neue FC-News" && git push
\`\`\`

Bleibt die PIN gleich, behalten unveränderte Bilder ihre Dateinamen (kein unnötiger Upload). Wird die PIN geändert,
einfach mit der neuen PIN bauen – alles wird neu verschlüsselt, alte Dateien werden entfernt.
Die \`.gitignore\` blockt Bild-/Video-/JSON-Dateien unter \`news/\`, damit nie versehentlich Klartext im Repo landet.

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
