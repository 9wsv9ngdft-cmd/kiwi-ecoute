#!/bin/bash
# Installe « Radio » sur le Mac mini : page à gros boutons + icône sur le bureau.
set -e
SRC="${RADIO_SRC:-https://raw.githubusercontent.com/9wsv9ngdft-cmd/kiwi-ecoute/main}"
DIR="$HOME/radio"; LABEL=fr.roxy.radio; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "1/4  La clé radio…"
{ command -v rtl_sdr && command -v rtl_tcp; } >/dev/null || brew install librtlsdr
command -v readsb >/dev/null || brew install readsb   # les avions
echo "2/4  Les fichiers…"
mkdir -p "$DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
curl -fsSL "$SRC/mac/radio.py" -o "$DIR/radio.py"
curl -fsSL "$SRC/mac/kiwi.py" -o "$DIR/kiwi.py"
curl -fsSL "$SRC/mac/radio.html" -o "$DIR/radio.html"
curl -fsSL "$SRC/mac/scene.js" -o "$DIR/scene.js"
curl -fsSL "$SRC/mac/world.js" -o "$DIR/world.js"
curl -fsSL "$SRC/mac/pays.js" -o "$DIR/pays.js"
curl -fsSL "$SRC/mac/three.min.js" -o "$DIR/three.min.js"   # la 3D (three.js 0.160.1, licence MIT)
curl -fsSL "$SRC/icon-512.png" -o "$DIR/icone.png"
[ -x "$DIR/venv/bin/python" ] || python3 -m venv "$DIR/venv"
"$DIR/venv/bin/python" -m pip install -q --disable-pip-version-check numpy
echo "3/4  Le démarrage automatique…"
cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$DIR/venv/bin/python</string><string>$DIR/radio.py</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>$HOME/Library/Logs/radio.log</string>
<key>StandardErrorPath</key><string>$HOME/Library/Logs/radio.log</string>
</dict></plist>
P
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
sleep 1
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "4/4  L'icône sur le bureau…"
APP="$HOME/Desktop/Radio.app"
rm -rf "$APP"
osacompile -o "$APP" -e 'open location "http://localhost:8090"'
SET=$(mktemp -d)/r.iconset; mkdir "$SET"
for s in 128 256 512; do sips -z $s $s "$DIR/icone.png" --out "$SET/icon_${s}x${s}.png" >/dev/null; done
iconutil -c icns "$SET" -o "$APP/Contents/Resources/applet.icns" && rm -f "$APP/Contents/Resources/Assets.car" && touch "$APP" || true
for i in $(seq 20); do curl -fs http://localhost:8090/etat >/dev/null && break; sleep 0.5; done
curl -fs http://localhost:8090/etat >/dev/null || { echo "La radio n'a pas démarré. Copie-moi ceci :"; tail -5 "$HOME/Library/Logs/radio.log"; exit 1; }
open "$APP"
echo "C'est prêt : double-clique sur « Radio » sur le bureau."
