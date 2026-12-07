#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SCRIPT="$SCRIPT_DIR/native/sync_host.py"
HOST_NAME="com.asciianimals.sync"
chmod +x "$HOST_SCRIPT"

EXT_ID="${1:-}"
if [[ -z "$EXT_ID" ]]; then
  EXT_ID="$(python3 - "$SCRIPT_DIR" <<'PY'
import glob, json, os, sys
target_dir = os.path.realpath(sys.argv[1])
for pref in sorted(glob.glob(os.path.expanduser("~/.config/google-chrome/*/Preferences"))):
    try:
        with open(pref, "r", encoding="utf-8") as f:
            data = json.load(f)
        for ext_id, info in data.get("extensions", {}).get("settings", {}).items():
            path = info.get("path", "")
            if path and os.path.realpath(path) == target_dir:
                print(ext_id)
                sys.exit(0)
    except Exception:
        pass
PY
)"
fi

if [[ -z "$EXT_ID" ]]; then
  echo "Could not auto-detect unpacked extension ID for $SCRIPT_DIR."
  echo "Usage: $0 <chrome-extension-id>"
  exit 1
fi

install_manifest() {
  local dir="$1"
  mkdir -p "$dir"
  cat > "$dir/$HOST_NAME.json" <<JSON
{
  "name": "$HOST_NAME",
  "description": "ASCII Animals Chrome Shortcuts Sync Host",
  "path": "$HOST_SCRIPT",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXT_ID/"
  ]
}
JSON
  echo "Registered $dir/$HOST_NAME.json for extension $EXT_ID"
}

install_manifest "$HOME/.config/google-chrome/NativeMessagingHosts"
if [[ -d "$HOME/.config/chromium" ]]; then
  install_manifest "$HOME/.config/chromium/NativeMessagingHosts"
fi
