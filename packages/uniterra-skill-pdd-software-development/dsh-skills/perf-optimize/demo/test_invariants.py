#!/usr/bin/env python3
"""Invariants for demo/pipeline.py.

INV-2 and INV-3 are closed-form and implementation-independent, so a bug in
code SHARED by both paths is still caught. INV-4 is the cross-implementation
check. The negative control must turn at least one of them red.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
N, MOD = int(os.environ.get("N", "100000")), 4000

def run(extra):
    env = dict(os.environ); env.update(extra)
    p = subprocess.run([sys.executable, os.path.join(HERE, "pipeline.py")],
                       capture_output=True, env=env)
    if p.returncode != 0:
        print(p.stderr.decode()); sys.exit(1)
    return json.loads(p.stdout)

slow = run({"PATH_MODE": "slow"})   # MUTANT inherited from parent env
fast = run({"PATH_MODE": "fast"})

# INV-1: every distinct residue must survive dedupe exactly once
assert slow["n"] == min(N, MOD), f"n={slow['n']} expected {min(N, MOD)}"
# INV-2: closed-form total. first occurrence of residue v is row i=v, so
#        total == sum(range(min(N, MOD)))
expect = sum(range(min(N, MOD)))
assert slow["total"] == expect, f"total={slow['total']} expected {expect}"
# INV-3: not trivially satisfied by skipping work
assert slow["total"] > 0 and slow["n"] > 0
# INV-4: the fast path must agree with the slow path
assert fast == slow, f"paths disagree: {slow} vs {fast}"
print(json.dumps({"ok": True, "n": slow["n"], "total": slow["total"]}))
