#!/bin/zsh
set -u
cd "${0:A:h}/.."
adb_bin="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
if [[ ! -x "$adb_bin" ]]; then adb_bin=$(command -v adb || true); fi
apk="android/app/build/outputs/apk/debug/app-debug.apk"
[[ -f "$apk" ]] || apk="dist/Monk Habit Tracker.apk"
if [[ ! -x "$adb_bin" || ! -f "$apk" ]]; then
  echo 'O APK ou a ferramenta adb está ausente. Veja as instruções no README do projeto.'
elif "$adb_bin" -d get-state 2>/dev/null | grep -qx device; then
  if "$adb_bin" -d install -r "$apk"; then
    voice_key="$HOME/Library/Application Support/retiro/gemini-galaxy"
    if [[ -s "$voice_key" ]]; then
      "$adb_bin" -d shell -T "run-as app.retiro.habitos sh -c 'umask 077; mkdir -p files; cat > files/gemini-galaxy'" < "$voice_key" || echo 'Para habilitar a voz, sincronize uma vez com o Mac.'
    fi
    "$adb_bin" -d shell am start -n app.retiro.habitos/.MainActivity
  fi
else
  echo 'Conecte o Galaxy por um cabo de dados, ative a depuração USB e autorize este Mac na tela do celular. Depois, execute novamente este arquivo.'
fi
read '?Pressione Enter para fechar.'
