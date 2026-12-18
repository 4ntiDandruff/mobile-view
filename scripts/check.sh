#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[*] 1. Syntax check JS (node --check)"
while IFS= read -r -d '' file; do
  node --check "$file"
done < <(find src tests -type f -name '*.js' -print0 2>/dev/null)
if [ -f dev-watcher.js ]; then
  node --check dev-watcher.js
fi
echo "[+] Syntax JS OK"

echo "[*] 2. Manifest MV3 & AC-06 zero-pollution check"
python3 - <<'PY'
import json, pathlib
m = json.loads(pathlib.Path("manifest.json").read_text(encoding="utf-8"))
assert m.get("manifest_version") == 3, "manifest_version must be 3"
assert "content_scripts" not in m, "AC-06 violation: static content_scripts forbidden"
assert "declarative_net_request" not in m, "AC-06 violation: static DNR rules forbidden"
assert "web_accessible_resources" not in m, "AC-06 violation: web_accessible_resources forbidden"
assert m.get("background", {}).get("service_worker") == "src/background/service-worker.js"
for key, rel in m.get("icons", {}).items():
    assert pathlib.Path(rel).is_file(), f"Missing icon: {rel}"
print("[+] Manifest MV3 & AC-06 OK")
PY

echo "[*] 3. Line ceiling check (<=300 lines per hand-written source file, blueprint <=350)"
python3 - <<'PY'
import pathlib, sys
violations = []
for base in ("src", "tests"):
    p = pathlib.Path(base)
    if not p.exists():
        continue
    for f in sorted(p.rglob("*")):
        if f.is_file() and f.suffix in {".js", ".css", ".html"}:
            n = len(f.read_text(encoding="utf-8").splitlines())
            if n > 300:
                violations.append((str(f), n, 300))
for single, limit in (("dev-watcher.js", 300), ("blueprint.md", 350)):
    f = pathlib.Path(single)
    if f.is_file():
        n = len(f.read_text(encoding="utf-8").splitlines())
        if n > limit:
            violations.append((single, n, limit))
if violations:
    for path, n, lim in violations:
        print(f"[-] Line limit exceeded: {path} ({n} > {lim})")
    sys.exit(1)
print("[+] Line ceilings OK")
PY

echo "[*] 4. CSS purity check (AC-10)"
if [ -f src/studio/studio.css ]; then
  python3 - <<'PY'
import pathlib, re, sys
css = pathlib.Path("src/studio/studio.css").read_text(encoding="utf-8")
rules = {
    "!important": r"!important",
    "@import": r"@import",
    "backdrop-filter": r"backdrop-filter",
    "box-shadow": r"box-shadow",
    "border:": r"(?<!-)border\s*:",
    "border-top/right/bottom/left:": r"border-(?:top|right|bottom|left)\s*:",
    "outline:": r"(?<!-)outline\s*:",
    "transition-all": r"transition\s*:\s*all\b",
    "external-url": r"https?://"
}
bad = []
for name, pat in rules.items():
    if re.search(pat, css, re.IGNORECASE):
        bad.append(name)
if bad:
    print("[-] AC-10 CSS violations:", ", ".join(bad))
    sys.exit(1)
print("[+] AC-10 CSS purity OK")
PY
else
  echo "[*] studio.css not created yet (skipped until Fase 3)"
fi

echo "[*] 5. Unit test suite (node --test)"
node --test tests/*.test.js

echo "[*] 6. Portable OPSEC scan"
python3 - <<'PY'
import pathlib, re, sys
patterns = [
    ("home-path", re.compile(r"/home/[a-zA-Z0-9._-]+/")),
    ("tailscale-ip", re.compile(r"\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b")),
    ("lan-ip", re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b")),
]
scan_files = [p for p in pathlib.Path(".").rglob("*") if p.is_file() and ".git" not in p.parts and "_metadata" not in p.parts and p.suffix in {".js", ".css", ".html", ".json", ".md", ".sh", ".py"}]
hits = []
for f in scan_files:
    if f.as_posix() == "scripts/check.sh":
        continue
    text = f.read_text(encoding="utf-8", errors="ignore")
    for label, pat in patterns:
        if pat.search(text):
            hits.append((f.as_posix(), label))
if hits:
    for path, label in hits:
        print(f"[-] OPSEC leak ({label}): {path}")
    sys.exit(1)
print(f"[+] Portable OPSEC scan OK ({len(scan_files)} files)")
PY

if [ -n "${OPSEC_SANITIZER:-}" ] && [ -f "$OPSEC_SANITIZER" ]; then
  python3 "$OPSEC_SANITIZER" --scan "$ROOT_DIR"
fi

echo "[+] ALL CHECKS PASSED (exit 0)"
