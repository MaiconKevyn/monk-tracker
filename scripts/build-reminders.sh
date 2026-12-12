#!/bin/sh
set -eu
# A plain Node-API module avoids tying the binary to one Electron ABI.
headers="$(node -p 'require("node:path").resolve(process.execPath, "../../include/node")')"
mkdir -p dist
clang -fobjc-arc -fblocks -arch arm64 -mmacosx-version-min=12.0 \
  -bundle -undefined dynamic_lookup -I"$headers" -framework Foundation -framework UserNotifications \
  desktop/reminders.m -o dist/monk-reminders.node
