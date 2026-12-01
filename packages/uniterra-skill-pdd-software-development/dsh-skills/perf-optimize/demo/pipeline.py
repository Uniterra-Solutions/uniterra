#!/usr/bin/env python3
"""Toy pipeline with two removable bottlenecks. PATH_MODE=slow|fast, MUTANT=1."""
import os, re, json

PATH = os.environ.get("PATH_MODE", "slow")
N = int(os.environ.get("N", "100000"))
MUTANT = os.environ.get("MUTANT") == "1"

# stage 1: build rows  (shared by both paths, costs the same either way)
rows = ["ord-%d-%d-%d" % (i, i % 4000, i % 13) for i in range(N)]

# stage 2: parse
if PATH == "slow":
    pat = re.compile(r"^ord-(\d+)-(\d+)-(\d+)$")
    ids = []
    for r in rows:
        m = pat.match(r)
        if m:
            ids.append((int(m.group(1)), int(m.group(2))))
else:
    ids = []
    for r in rows:
        _, a, b, _c = r.split("-")
        ids.append((int(a), int(b)))

# stage 3: dedupe on second field, keep first occurrence
if PATH == "slow":
    seen, out = [], []                  # O(n^2) membership
    for k, v in ids:
        if v not in seen:
            seen.append(v)
            out.append((k, v))
else:
    seen, out = set(), []               # O(n)
    for k, v in ids:
        if v not in seen:
            seen.add(v)
            out.append((k, v))

total = sum(k for k, _ in out)
if MUTANT:
    total += 1                          # deliberate regression

print(json.dumps({"n": len(out), "total": total}))
