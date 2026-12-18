#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  echo "Falta o Node.js. Instale em https://nodejs.org e abra este arquivo de novo."
  read -r
  exit 1
fi
(sleep 2; open http://localhost:3000) &
node server.js
