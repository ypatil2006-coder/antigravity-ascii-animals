#!/usr/bin/env python3
import glob
import json
import os
import struct
import sys
from urllib.parse import urlparse


def read_message():
    raw_len = sys.stdin.buffer.read(4)
    if not raw_len or len(raw_len) < 4:
        return None
    msg_len = struct.unpack("<I", raw_len)[0]
    if msg_len == 0 or msg_len > 1024 * 1024:
        return None
    raw_msg = sys.stdin.buffer.read(msg_len)
    if len(raw_msg) < msg_len:
        return None
    return json.loads(raw_msg.decode("utf-8"))


def send_message(payload):
    encoded = json.dumps(payload).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def extract_extension_id(argv):
    for arg in argv[1:]:
        if arg.startswith("chrome-extension://"):
            parsed = urlparse(arg)
            if parsed.netloc:
                return parsed.netloc
    return ""


def find_preferences_files():
    roots = [
        "~/.config/google-chrome",
        "~/.config/chromium",
        "~/.config/BraveSoftware/Brave-Browser",
        "~/.config/microsoft-edge",
    ]
    files = []
    for root in roots:
        expanded = os.path.expanduser(root)
        if not os.path.isdir(expanded):
            continue
        for pref in glob.glob(os.path.join(expanded, "*", "Preferences")):
            if os.path.isfile(pref):
                files.append(pref)
    return files


def valid_shortcut(item):
    if not isinstance(item, dict):
        return None
    url = (item.get("url") or "").strip()
    if not url:
        return None
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    title = (item.get("title") or "").strip() or parsed.netloc.removeprefix("www.")
    return {"title": title, "url": url}


def load_chrome_shortcuts(ext_id):
    pref_files = find_preferences_files()
    if not pref_files:
        return None, "No Chrome Preferences file found"

    matched = []
    fallback = []
    for pref_path in pref_files:
        try:
            with open(pref_path, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            continue

        profile_name = os.path.basename(os.path.dirname(pref_path))
        mtime = os.path.getmtime(pref_path)
        settings = data.get("extensions", {}).get("settings", {})
        entry = (mtime, profile_name, data)

        if ext_id and ext_id in settings:
            matched.append(entry)
        elif profile_name == "Default":
            fallback.append(entry)

    candidates = sorted(matched, reverse=True) or sorted(fallback, reverse=True)
    if not candidates:
        return None, "No matching Chrome profile found"

    for _, profile_name, data in candidates:
        raw_list = data.get("custom_links", {}).get("list", [])
        if not isinstance(raw_list, list):
            continue
        shortcuts = []
        for item in raw_list:
            cleaned = valid_shortcut(item)
            if cleaned:
                shortcuts.append(cleaned)
            if len(shortcuts) >= 10:
                break
        if shortcuts:
            return {"profile": profile_name, "shortcuts": shortcuts}, None

    return {"profile": candidates[0][1], "shortcuts": []}, None


def main():
    msg = read_message()
    if msg is None:
        return

    action = msg.get("action")
    if action not in ("get_shortcuts", "ping"):
        send_message({"ok": False, "error": f"Unknown action: {action}"})
        return

    if action == "ping":
        send_message({"ok": True})
        return

    ext_id = extract_extension_id(sys.argv)
    result, err = load_chrome_shortcuts(ext_id)
    if err:
        send_message({"ok": False, "error": err})
        return

    send_message({
        "ok": True,
        "profile": result["profile"],
        "shortcuts": result["shortcuts"],
    })


if __name__ == "__main__":
    main()
