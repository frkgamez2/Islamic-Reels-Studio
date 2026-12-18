#!/usr/bin/env bash
# Installs Aider (open-source coding agent) with Python 3.12 via uv. No Docker, ~300 MB.
set -euo pipefail
python3 -m pip install --user -q uv
python3 -m uv tool install --python 3.12 aider-chat
echo "Installed: $(aider --version 2>/dev/null || echo 'add ~/.local/bin to PATH')"
