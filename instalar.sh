#!/usr/bin/env bash
# Uso: bash instalar.sh   (desde dentro de la carpeta portal-estado)
set -e
cd "$(dirname "$0")"
dpkg -s python3-flask >/dev/null 2>&1 || sudo apt install -y python3-flask
python3 app.py validate
python3 -m unittest 2>&1 | tail -3
python3 app.py install-timer --hour 08
python3 app.py refresh || true
python3 app.py fetch-flags || true   # banderas oficiales (si hay red)
systemctl --user restart portal-estado.service 2>/dev/null || true
echo "Listo → http://127.0.0.1:5000"
