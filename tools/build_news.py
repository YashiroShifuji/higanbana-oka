#!/usr/bin/env python3
"""Baut die PIN-geschützten Inhalte der News-Seite (news/).

Liest die Klartext-Quellen aus einem Ordner AUSSERHALB des Repos
(Standard: ../higanbana-news-src, änderbar mit NEWS_SRC=/pfad) und die PIN aus
der Umgebungsvariable FC_NEWS_PIN. Geschrieben werden nur verschlüsselte Dateien:

  news/data/content.enc      JSON-Hülle: Salt, IV, verschlüsselte Beitragsliste
  news/data/m/<name>.bin     verschlüsselte Bilder/Videos (12 Byte IV + Chiffrat)

Verfahren (wie staticrypt): Schlüssel = PBKDF2-SHA256(PIN, Salt, ITERATIONS),
Verschlüsselung = AES-256-GCM. Die PIN wird nirgends gespeichert oder ausgegeben.

Aufruf:  FC_NEWS_PIN=xxxx python3 tools/build_news.py
"""
import base64, hashlib, hmac, io, json, mimetypes, os, re, secrets, sys
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITERATIONS = 1_000_000         # macht jeden PIN-Versuch teuer (Brute-Force bremsen)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.abspath(os.environ.get("NEWS_SRC", os.path.join(ROOT, "..", "higanbana-news-src")))
OUT = os.path.join(ROOT, "news", "data")
MEDIA = os.path.join(OUT, "m")
ENVELOPE = os.path.join(OUT, "content.enc")
IMAGE_MAX = 2000              # längste Bildkante in Pixeln (Zeitungsseiten bleiben lesbar)
IMAGE_QUALITY = 88            # WebP-Qualität für News- und Rote-Rabe-Bilder
TAGEBUCH_QUALITY = 95         # Tagebuch-Seiten: höhere Qualität, damit die kleine Handschrift lesbar bleibt
b64 = lambda b: base64.b64encode(b).decode()


def die(msg):
    print("Fehler:", msg, file=sys.stderr)
    sys.exit(1)


def derive(pin, salt, iterations):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, iterations, dklen=32)


def encrypt(key, data, aad=b""):
    iv = secrets.token_bytes(12)
    return iv, AESGCM(key).encrypt(iv, data, aad or None)


def optimise_image(path, quality=IMAGE_QUALITY):
    """Bild verkleinern/komprimieren -> (bytes, mime). GIFs bleiben unverändert.
    Bilder, deren längste Kante höchstens IMAGE_MAX ist, behalten ihre Originalauflösung."""
    from PIL import Image
    if path.lower().endswith(".gif"):
        return open(path, "rb").read(), "image/gif"
    im = Image.open(path)
    im.thumbnail((IMAGE_MAX, IMAGE_MAX), Image.LANCZOS)
    buf = io.BytesIO()
    if im.mode in ("RGBA", "LA", "P"):
        im.convert("RGBA").save(buf, "WEBP", quality=quality, method=6)
    else:
        im.convert("RGB").save(buf, "WEBP", quality=quality, method=6)
    return buf.getvalue(), "image/webp"


def main():
    pin = os.environ.get("FC_NEWS_PIN", "")
    if not re.fullmatch(r"\d{4}", pin):
        die("FC_NEWS_PIN fehlt oder ist keine 4-stellige Zahl.")
    if os.path.commonpath([SRC, ROOT]) == ROOT:
        die("Der Quellordner darf nicht im Repo liegen (Klartext würde sonst veröffentlicht).")
    src_json = os.path.join(SRC, "content.json")
    if not os.path.exists(src_json):
        die(f"{src_json} nicht gefunden.")
    content = json.load(open(src_json, encoding="utf-8"))
    os.makedirs(MEDIA, exist_ok=True)

    # Salt wiederverwenden, solange die PIN gleich bleibt -> unveränderte Medien behalten ihren Dateinamen
    salt, key, reuse = None, None, False
    if os.path.exists(ENVELOPE):
        try:
            env = json.load(open(ENVELOPE))
            old_salt = base64.b64decode(env["salt"])
            k = derive(pin, old_salt, env["iterations"])
            AESGCM(k).decrypt(base64.b64decode(env["iv"]), base64.b64decode(env["ct"]), None)
            if env["iterations"] == ITERATIONS:
                salt, key, reuse = old_salt, k, True
        except Exception:
            pass
    if not reuse:
        salt = secrets.token_bytes(16)
        key = derive(pin, salt, ITERATIONS)
        print("Neuer Salt (PIN oder Einstellungen geändert) – alle Medien werden neu verschlüsselt.")

    used = set()

    def handle_media(item, quality=IMAGE_QUALITY):
        t = item.get("type")
        if t == "youtube":
            if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", item.get("id", "")):
                die(f"Ungültige YouTube-ID: {item.get('id')!r}")
            return {"type": "youtube", "id": item["id"], "title": item.get("title", "")}
        if t not in ("image", "video"):
            die(f"Unbekannter Medientyp {t!r}")
        path = os.path.join(SRC, item["file"])
        if not os.path.exists(path):
            die(f"Datei fehlt: {path}")
        if t == "image":
            data, mime = optimise_image(path, quality)
        else:
            data = open(path, "rb").read()
            mime = mimetypes.guess_type(path)[0] or "video/mp4"
        # Dateiname = HMAC über den Inhalt (verrät ohne Schlüssel nichts über den Inhalt)
        name = hmac.new(key, data, hashlib.sha256).hexdigest()[:24]
        used.add(name + ".bin")
        target = os.path.join(MEDIA, name + ".bin")
        if not (reuse and os.path.exists(target)):
            iv, ct = encrypt(key, data)
            with open(target, "wb") as f:
                f.write(iv + ct)
        out = {"type": t, "src": f"data/m/{name}.bin", "mime": mime, "alt": item.get("alt", "")}
        if t == "image":
            from PIL import Image
            w, h = Image.open(io.BytesIO(data)).size
            out.update(width=w, height=h)
        if item.get("poster"):
            out["poster"] = handle_media({"type": "image", "file": item["poster"]}, quality)["src"]
        return out

    payload = {"news": [], "rabe": [], "tagebuch": {"entries": []}}
    for section in ("news", "rabe"):
        for post in content.get(section, []):
            p = {k: v for k, v in post.items() if k != "media" and v is not None}
            p["media"] = [handle_media(m) for m in post.get("media", [])]
            payload[section].append(p)

    # Die Tagebücher der Lalathekerin: Titel, Untertitel und die Eintragsliste aus content.json.
    # Neuen Eintrag hinzufügen: siehe "_hinweis_tagebuch" in content.json (Quelle außerhalb des Repos).
    tb = content.get("tagebuch") or {}
    if isinstance(tb, list):          # auch eine reine Eintragsliste wird akzeptiert
        tb = {"entries": tb}
    payload["tagebuch"] = {k: v for k, v in tb.items() if k != "entries" and v is not None}
    payload["tagebuch"]["entries"] = []
    for post in tb.get("entries", []):
        p = {k: v for k, v in post.items() if k != "media" and v is not None}
        p["media"] = [handle_media(m, TAGEBUCH_QUALITY) for m in post.get("media", [])]
        payload["tagebuch"]["entries"].append(p)

    plain = json.dumps(payload, ensure_ascii=False).encode()
    iv, ct = encrypt(key, plain)
    with open(ENVELOPE, "w") as f:
        json.dump({"v": 1, "kdf": "PBKDF2-SHA256", "iterations": ITERATIONS, "cipher": "AES-256-GCM",
                   "salt": b64(salt), "iv": b64(iv), "ct": b64(ct)}, f)
    removed = 0
    for fn in os.listdir(MEDIA):
        if fn not in used:
            os.remove(os.path.join(MEDIA, fn)); removed += 1
    n_tb = len(payload["tagebuch"]["entries"])
    n_media = sum(len(p["media"]) for s in ("news", "rabe") for p in payload[s]) + sum(len(p["media"]) for p in payload["tagebuch"]["entries"])
    print(f"Fertig: {len(payload['news'])} News, {len(payload['rabe'])} Rote-Rabe-Ausgaben, {n_tb} Tagebuch-Einträge, {n_media} Medien"
          f" verschlüsselt ({removed} alte Mediendateien entfernt).")


if __name__ == "__main__":
    main()
