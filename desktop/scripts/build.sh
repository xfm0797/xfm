#!/bin/sh
set -e
cd "$(dirname "$0")/.."
WAILS="${WAILS:-wails}"
"$WAILS" build -o xfm-desktop
echo "Built: $(pwd)/xfm-desktop"
