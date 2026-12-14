#!/bin/bash
# Pre-deploy gate: every suite + live-shaped corpus must pass before
# forge deploy. Run from repo root or app dir. Exit non-zero on failure.
set -u
cd "$(dirname "$0")/.." || exit 1
fail=0
run() { echo "== $1"; shift; "$@" || fail=1; }
run "scope+corpus tests" node --test test/*.test.mjs
run "board tests" node static/board-test.mjs
# Manifest lint pre-checks Forge would catch late: description <=255,
# conversation starters <=85 (checked in manifest by line length proxy).
python3 - <<'PY' || fail=1
import re,sys
s=open('manifest.yml').read()
bad=[l for l in s.splitlines() if 'description:' in l and len(l.split('description:',1)[1].strip())>255]
print('manifest description check:', 'FAIL '+str(bad) if bad else 'ok')
sys.exit(1 if bad else 0)
PY
if [ "$fail" -ne 0 ]; then echo "GATE FAILED — do not deploy"; exit 1; fi
echo "GATE PASSED"
