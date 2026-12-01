#!/usr/bin/env python3
"""Measurement plumbing for a closed optimization loop. Stdlib only.

Subcommands, each printing exactly one JSON object on stdout:
  run     time a command N times, drop warmup, emit a record
  cmp     compare two records; refuse to call a win that is inside noise
  ledger  append / read / best  (append-only jsonl, the loop's only memory)
  gate    run the invariant suite, then the negative control (a mutation
          that MUST turn it red). A green negative control voids the loop.
"""
import argparse, json, os, shlex, statistics as st, subprocess, sys, time, pathlib

def _die(msg, extra=None):
    print(json.dumps({"ok": False, "error": msg, **(extra or {})}))
    sys.exit(2)

def _run_once(cmd, cwd, env):
    t0 = time.perf_counter()
    p = subprocess.run(cmd, shell=True, cwd=cwd, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return time.perf_counter() - t0, p

def cmd_run(a):
    env = dict(os.environ)
    for kv in a.env or []:
        k, _, v = kv.partition("=")
        env[k] = v
    times = []
    for i in range(a.warmup + a.repeat):
        dt, p = _run_once(a.cmd, a.cwd, env)
        if p.returncode != 0:
            _die("command failed", {"rc": p.returncode,
                                    "stderr": p.stderr.decode()[-800:]})
        if i >= a.warmup:
            times.append(dt)
    if len(times) < 2:
        _die("need repeat >= 2 to estimate noise")
    mean = st.fmean(times)
    rec = {"ok": True, "label": a.label, "cmd": a.cmd, "n": len(times),
           "median_s": st.median(times), "min_s": min(times), "max_s": max(times),
           "p10_s": sorted(times)[max(0, int(0.10 * len(times)) - 1)],
           "p90_s": sorted(times)[min(len(times) - 1, int(0.90 * len(times)))],
           "cv": (st.stdev(times) / mean) if mean else 9.99,
           "ts": time.time()}
    if a.out:
        pathlib.Path(a.out).write_text(json.dumps(rec, indent=2))
    print(json.dumps(rec))

def cmd_cmp(a):
    b = json.loads(pathlib.Path(a.base).read_text())
    c = json.loads(pathlib.Path(a.cand).read_text())
    if not (b.get("ok") and c.get("ok")):
        _die("a record is not ok")
    speedup = b["median_s"] / c["median_s"]
    noise = max(b["cv"], c["cv"])
    overlap = not (c["p90_s"] < b["p10_s"])          # true when ranges intersect
    if speedup >= a.threshold and (not overlap or speedup >= 1.5):
        verdict = "win"
    elif speedup < a.threshold and noise > a.max_cv:
        verdict = "unstable"      # too noisy to tell whether it clears the bar
    elif speedup >= a.threshold:
        verdict = "weak"          # clears the bar, ranges still overlap
    else:
        verdict = "no_win"
    print(json.dumps({"ok": verdict == "win", "verdict": verdict,
                      "speedup": round(speedup, 4), "noise_cv": round(noise, 4),
                      "base_median_s": round(b["median_s"], 6),
                      "cand_median_s": round(c["median_s"], 6),
                      "ranges_overlap": overlap,
                      "threshold": a.threshold, "max_cv": a.max_cv}))

def cmd_ledger(a):
    p = pathlib.Path(a.path)
    if a.action == "append":
        rec = {"ts": time.time(), "turn": a.turn, "hypothesis": a.hypothesis,
               "mechanism": a.mechanism, "predicted_bound": a.predicted_bound,
               "result": json.loads(a.result) if a.result else None,
               "artifact": a.artifact, "notes": a.notes}
        with p.open("a") as f:
            f.write(json.dumps(rec) + "\n")
        print(json.dumps({"ok": True, "appended": rec}))
    elif a.action == "read":
        rows = [json.loads(l) for l in p.read_text().splitlines() if l.strip()]
        print(json.dumps({"ok": True, "turns": len(rows), "rows": rows}))
    elif a.action == "best":
        rows = [json.loads(l) for l in p.read_text().splitlines() if l.strip()]
        scored = [(r["result"]["speedup"], i, r) for i, r in enumerate(rows)
                  if r.get("result") and "speedup" in r["result"]]
        if not scored:
            _die("no scored turn in ledger")
        sp, i, r = max(scored)
        print(json.dumps({"ok": True, "best_speedup": sp, "turn_index": i,
                          "best": r}))
    # honesty check: consecutive non-improvements, used by the stop rule
    elif a.action == "streak":
        rows = [json.loads(l) for l in p.read_text().splitlines() if l.strip()]
        sps = [r["result"]["speedup"] for r in rows if r.get("result") and "speedup" in r["result"]]
        best, streak = 0.0, 0
        for s in sps:
            if s > best:
                best, streak = s, 0
            else:
                streak += 1
        print(json.dumps({"ok": True, "turns_scored": len(sps),
                          "best_speedup": best, "no_improve_streak": streak}))

def cmd_gate(a):
    env = dict(os.environ)
    for kv in a.env or []:
        k, _, v = kv.partition("="); env[k] = v
    _, good = _run_once(a.test, a.cwd, env)
    menv = dict(env)
    for kv in a.mutate_env or []:
        k, _, v = kv.partition("="); menv[k] = v
    _, bad = _run_once(a.mutate, a.cwd, menv)
    passed = good.returncode == 0
    caught = bad.returncode != 0
    out = {"ok": passed and caught, "invariants_pass": passed,
           "negative_control_caught": caught,
           "test_rc": good.returncode, "mutant_rc": bad.returncode}
    if not caught:
        out["fatal"] = ("negative control stayed green: the suite cannot "
                        "detect a deliberate regression. Harness is void — "
                        "stop the loop and fix the suite.")
    if not passed:
        out["fatal"] = out.get("fatal", "invariants already fail on the candidate")
    print(json.dumps(out))

p = argparse.ArgumentParser(prog="loop")
sub = p.add_subparsers(dest="cmd", required=True)

r = sub.add_parser("run"); r.add_argument("--cmd", required=True)
r.add_argument("--cwd", default="."); r.add_argument("--repeat", type=int, default=7)
r.add_argument("--warmup", type=int, default=2); r.add_argument("--label", default="run")
r.add_argument("--env", action="append"); r.add_argument("--out")
r.set_defaults(fn=cmd_run)

c = sub.add_parser("cmp"); c.add_argument("--base", required=True)
c.add_argument("--cand", required=True); c.add_argument("--threshold", type=float, default=1.2)
c.add_argument("--max-cv", type=float, default=0.05); c.set_defaults(fn=cmd_cmp)

l = sub.add_parser("ledger"); l.add_argument("action", choices=["append", "read", "best", "streak"])
l.add_argument("--path", default="ledger.jsonl"); l.add_argument("--turn", type=int, default=0)
l.add_argument("--hypothesis"); l.add_argument("--mechanism"); l.add_argument("--predicted-bound", dest="predicted_bound")
l.add_argument("--result"); l.add_argument("--artifact"); l.add_argument("--notes")
l.set_defaults(fn=cmd_ledger)

g = sub.add_parser("gate"); g.add_argument("--test", required=True)
g.add_argument("--mutate", required=True); g.add_argument("--mutate-env", action="append", dest="mutate_env")
g.add_argument("--cwd", default="."); g.add_argument("--env", action="append")
g.set_defaults(fn=cmd_gate)

a = p.parse_args(); a.fn(a)
