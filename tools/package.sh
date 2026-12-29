#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
python3 -B tools/package_macos.py
