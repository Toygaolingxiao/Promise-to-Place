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
import sys
try:
    import yaml
    d=yaml.safe_load(open('manifest.yml'))
    bad=[]
    def walk(o):
        if isinstance(o,dict):
            for k,v in o.items():
                if k=='description' and isinstance(v,str) and len(v)>255: bad.append((len(v),v[:60]))
                if k=='conversationStarters':
                    bad.extend((len(x),x) for x in v if len(x)>85)
                walk(v)
        elif isinstance(o,list):
            for v in o: walk(v)
    walk(d)
except ImportError:
    bad=[('no-yaml','install pyyaml')]
print('manifest description/starter check:', 'FAIL '+str(bad) if bad else 'ok')
sys.exit(1 if bad else 0)
PY
if [ "$fail" -ne 0 ]; then echo "GATE FAILED — do not deploy"; exit 1; fi
echo "GATE PASSED"
