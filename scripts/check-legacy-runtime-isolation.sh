#!/usr/bin/env bash
set -euo pipefail

python3 - <<'PY'
from pathlib import Path
import json
import re

root = Path("src")
legacy_suffixes = (".functions.ts", ".server.ts")
forbidden_import = re.compile(r"""(?:\.functions|\.server)$|@tanstack/react-start|auth-(?:middleware|attacher)$""")
server_only = re.compile(r"""\b(?:client\.server|supabaseAdmin|SUPABASE_SERVICE_ROLE_KEY)\b""")
static_or_dynamic_import = re.compile(
    r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']""",
    re.MULTILINE,
)

errors = []
for path in root.rglob("*"):
    if not path.is_file() or path.suffix not in (".ts", ".tsx", ".js", ".jsx"):
        continue

    source = path.read_text(errors="replace")
    if path.name.endswith(legacy_suffixes):
        errors.append(f"{path}: legacy server module remains in the React SPA source tree")

    for match in static_or_dynamic_import.finditer(source):
        target = match.group(1)
        if forbidden_import.search(target):
            line = source[:match.start()].count(chr(10)) + 1
            errors.append(f"{path}:{line}: legacy runtime import {target}")

    for match in server_only.finditer(source):
        line = source[:match.start()].count(chr(10)) + 1
        errors.append(f"{path}:{line}: server-only Supabase reference")

for relative in (
    Path("integrations/supabase/auth-middleware.ts"),
    Path("integrations/supabase/auth-attacher.ts"),
):
    if (root / relative).exists():
        errors.append(f"{root / relative}: obsolete TanStack Start middleware remains")

package = json.loads(Path("package.json").read_text())
for section in ("dependencies", "devDependencies"):
    if "@tanstack/react-start" in package.get(section, {}):
        errors.append(f"package.json: @tanstack/react-start remains in {section}")

if errors:
    print(chr(10).join(errors))
    raise SystemExit("ERROR: TanStack Start/server runtime remains in the React SPA source tree.")

print("OK: pure React SPA source boundary; no TanStack Start, server modules or service-role client remain.")
PY
