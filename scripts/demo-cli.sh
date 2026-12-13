#!/usr/bin/env bash
# End-to-end CLI demo with a throwaway workspace. No network. Exits non-zero on any failure.
set -euo pipefail
CLI="env -i PATH=$PATH HOME=/tmp node $(cd "$(dirname "$0")/.." && pwd)/packages/cli/dist/index.js"
W=$(mktemp -d)
export SOURCE_DATE_EPOCH=1765700000
cd "$W"
mkdir -p ws/src && cd ws
printf 'export const add = (a, b) => a + b;\n' > src/math.js
printf 'SECRET_TOKEN=never-in-a-capsule\n' > .env
$CLI init --name demo --setup "npm ci" --entrypoint "npm test"
$CLI log --exit 1 -- npm test
$CLI checkpoint -m "reproduced bug"
printf 'export const add = (a, b) => Number(a) + Number(b);\n' > src/math.js
printf 'import "./src/math.js";\n' > index.js
$CLI log --exit 0 -- npm test
$CLI checkpoint -m "fixed coercion"
$CLI diff --lines
$CLI export ../demo.capsule
$CLI verify ../demo.capsule
if grep -q never-in-a-capsule ../demo.capsule; then echo "secret leaked"; exit 1; fi
$CLI restore ../demo.capsule ../restored
cd ../restored
$CLI resume
test "$(cat src/math.js)" = 'export const add = (a, b) => Number(a) + Number(b);'
python3 - ../demo.capsule ../bad.capsule <<'PY'
import sys
b = bytearray(open(sys.argv[1], "rb").read())
i = b.find(b"Number(a)")
b[i] ^= 1
open(sys.argv[2], "wb").write(b)
PY
if $CLI verify ../bad.capsule; then echo "tampering not detected"; exit 1; fi
echo "CLI demo OK"
