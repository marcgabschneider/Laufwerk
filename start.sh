#!/bin/bash
# Laufwerk – installieren und starten (macOS, Linux).
# Erster Start: Node.js (falls nötig, ohne Admin-Rechte nach .runtime/), KI-Zugang, Pakete, Build.
# Danach: Start auf http://127.0.0.1:3000. Ctrl+C oder Fenster schließen beendet Laufwerk.
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
WEB="$ROOT/web"
RUNTIME="$ROOT/.runtime"
PORT="${LAUFWERK_PORT:-3000}"
URL="http://127.0.0.1:$PORT"
NODE_DIST="https://nodejs.org/dist"
NODE_FALLBACK="v22.22.2"

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mFehler: %s\033[0m\n' "$*"; exit 1; }

cd "$WEB" || fail "Ordner 'web' nicht gefunden."

# ---------------------------------------------------------------- 1. Node.js (>= 20)
node_ok() { command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 20 ]; }
[ -x "$RUNTIME/node/bin/node" ] && export PATH="$RUNTIME/node/bin:$PATH"
if ! node_ok; then
  say "Node.js wird eingerichtet (einmalig, ca. 50 MB) …"
  case "$(uname -s)" in Darwin) OS=darwin ;; Linux) OS=linux ;; *) fail "Nur macOS und Linux werden unterstützt." ;; esac
  case "$(uname -m)" in arm64|aarch64) ARCH=arm64 ;; x86_64|amd64) ARCH=x64 ;; *) fail "Unbekannte Architektur $(uname -m)" ;; esac
  VERSION="$(curl -fsSL "$NODE_DIST/index.tab" 2>/dev/null | awk -F'\t' 'NR>1 && $10!="-" {print $1; exit}')"
  [ -n "$VERSION" ] || VERSION="$NODE_FALLBACK"
  PKG="node-$VERSION-$OS-$ARCH"; TMP="$(mktemp -d)"
  curl -fL --progress-bar "$NODE_DIST/$VERSION/$PKG.tar.gz" -o "$TMP/node.tar.gz" || fail "Download von Node.js fehlgeschlagen."
  if curl -fsSL "$NODE_DIST/$VERSION/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt" 2>/dev/null; then
    EXPECTED="$(grep " $PKG.tar.gz\$" "$TMP/SHASUMS256.txt" | awk '{print $1}')"
    ACTUAL="$( (shasum -a 256 "$TMP/node.tar.gz" 2>/dev/null || sha256sum "$TMP/node.tar.gz") | awk '{print $1}')"
    [ -z "$EXPECTED" ] || [ "$EXPECTED" = "$ACTUAL" ] || fail "Prüfsumme von Node.js stimmt nicht."
  fi
  rm -rf "$RUNTIME/node" && mkdir -p "$RUNTIME"
  tar -xzf "$TMP/node.tar.gz" -C "$RUNTIME" && mv "$RUNTIME/$PKG" "$RUNTIME/node" || fail "Entpacken fehlgeschlagen."
  rm -rf "$TMP"; export PATH="$RUNTIME/node/bin:$PATH"
  node_ok || fail "Node.js konnte nicht eingerichtet werden."
fi
echo "Node.js $(node -v)"

# ---------------------------------------------------------------- 2. KI-Zugang (einmalig)
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  say "KI für Coach und Planer wählen"
  echo "  1) Claude-Abo über Claude Code (kein API-Schlüssel; Claude Code muss installiert und angemeldet sein)"
  echo "  2) ChatGPT-Abo über Codex (kein API-Schlüssel; Codex muss installiert und angemeldet sein)"
  echo "  3) Claude API (Anthropic-API-Schlüssel)"
  echo "  4) OpenAI API (API-Schlüssel, unabhängig vom ChatGPT-Abo)"
  echo "  5) Lokales Modell (Ollama, LM Studio)"
  echo "  6) Später (Einstellungen in web/.env.local)"
  read -r -p "Auswahl [1-6]: " CHOICE
  STYLE=""; BASE=""; KEY=""; MODEL=""
  case "$CHOICE" in
    1) STYLE=claude-cli; MODEL=sonnet
       command -v claude >/dev/null 2>&1 || [ -x "$HOME/.local/bin/claude" ] || echo "Hinweis: 'claude' nicht gefunden. Installation: https://docs.claude.com/claude-code" ;;
    2) STYLE=codex-cli
       if ! command -v codex >/dev/null 2>&1; then echo "Hinweis: 'codex' nicht gefunden. Installation: curl -fsSL https://chatgpt.com/codex/install.sh | sh  danach: codex login"
       elif ! codex login status >/dev/null 2>&1; then echo "Hinweis: Codex ist nicht angemeldet. Bitte einmal ausführen: codex login"; fi ;;
    3) STYLE=anthropic; BASE=https://api.anthropic.com/v1
       read -r -s -p "Anthropic-API-Schlüssel (unsichtbar): " KEY; echo
       read -r -p "Modell-ID (siehe docs.claude.com → Models): " MODEL ;;
    4) STYLE=openai; BASE=https://api.openai.com/v1
       read -r -s -p "OpenAI-API-Schlüssel (unsichtbar): " KEY; echo
       read -r -p "Modell-ID (siehe platform.openai.com/docs/models): " MODEL ;;
    5) STYLE=openai
       read -r -p "Adresse [http://localhost:11434/v1]: " BASE; BASE="${BASE:-http://localhost:11434/v1}"
       read -r -p "Modellname (z. B. aus 'ollama list'): " MODEL ;;
    *) ;;
  esac
  if [ -n "$STYLE" ]; then
    awk -v s="$STYLE" -v b="$BASE" -v k="$KEY" -v m="$MODEL" '
      /^LLM_API_STYLE=/ {print "LLM_API_STYLE=" s; next}
      /^LLM_BASE_URL=/  {print "LLM_BASE_URL=" b; next}
      /^LLM_API_KEY=/   {print "LLM_API_KEY=" k; next}
      /^LLM_MODEL=/     {print "LLM_MODEL=" m; next}
      {print}' .env.local > .env.local.tmp && mv .env.local.tmp .env.local
  fi
  chmod 600 .env.local
  echo "Gespeichert in web/.env.local"
fi

# ---------------------------------------------------------------- 3. Installieren & bauen
if [ ! -d node_modules ] || [ package.json -nt node_modules ]; then
  say "Pakete werden installiert …"
  npm install --no-audit --no-fund || fail "npm install fehlgeschlagen."
  touch node_modules
fi
if [ ! -f .next/BUILD_ID ] || [ -n "$(find app lib prompts scripts ../frontend ../engine/runengine.js next.config.mjs package.json -newer .next/BUILD_ID -type f 2>/dev/null | grep -v '^lib/ui/' | grep -v '^lib/runengine.js$' | head -1)" ]; then
  say "App wird gebaut …"
  npm run build || fail "Build fehlgeschlagen."
fi

# ---------------------------------------------------------------- 4. Starten
open_url() { command -v open >/dev/null && open "$URL" || { command -v xdg-open >/dev/null && xdg-open "$URL" >/dev/null 2>&1 || true; }; }
if curl -fs "$URL/api/me" >/dev/null 2>&1; then say "Laufwerk läuft bereits: $URL"; open_url; exit 0; fi
say "Laufwerk startet auf $URL  (beenden: Ctrl+C)"
npx next start -H 127.0.0.1 -p "$PORT" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; exit 0' INT TERM HUP
for _ in $(seq 1 60); do
  curl -fs "$URL/api/me" >/dev/null 2>&1 && break
  kill -0 $SERVER 2>/dev/null || fail "Server konnte nicht starten (Port $PORT belegt?)."
  sleep 1
done
[ -n "${LAUFWERK_NO_BROWSER:-}" ] || open_url
wait $SERVER
