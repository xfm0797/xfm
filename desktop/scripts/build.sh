#!/bin/sh
set -e
cd "$(dirname "$0")/.."
GO="${GO:-go}"
"$GO" build -trimpath -ldflags="-s -w" -o xfm-desktop .
echo "Built: $(pwd)/xfm-desktop"
