"""Writes web/magic-data.js from data/results/magic.json and data/sources/magic.json (run after magic.py)."""
import json, os
H = os.path.dirname(os.path.abspath(__file__))
r = json.load(open(os.path.join(H, "..", "data", "results", "magic.json")))
s = json.load(open(os.path.join(H, "..", "data", "sources", "magic.json")))
open(os.path.join(H, "..", "web", "magic-data.js"), "w").write("window.MAGIC = " + json.dumps({"results": r, "sources": s}, separators=(",", ":")) + ";\n")
