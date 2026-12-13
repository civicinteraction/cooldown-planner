"""Bundle the game into one self-contained HTML file (game/build/world-table.html) for sharing as a single page."""
import os, re
W = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web")
html = open(os.path.join(W, "index.html")).read()
html = re.sub(r'<script src="([a-z.]+)"></script>', lambda m: "<script>\n" + open(os.path.join(W, m.group(1))).read() + "\n</script>", html)
out = os.path.join(W, "..", "build", "world-table.html"); open(out, "w").write(html); print("wrote", out, os.path.getsize(out) // 1024, "KB")
