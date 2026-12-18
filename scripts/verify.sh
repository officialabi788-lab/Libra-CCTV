#!/usr/bin/env bash
# Static verification of LIBRA CCTV source tree
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "== LIBRA CCTV verification =="
echo "Android Kotlin sources: $(find "$ROOT/android/app/src/main/java" -name '*.kt' | wc -l)"
echo "Android layouts: $(find "$ROOT/android/app/src/main/res/layout" -name '*.xml' | wc -l)"
echo "Web TS/TSX sources: $(find "$ROOT/web-dashboard/src" -name '*.ts*' | wc -l)"
echo "SQL migrations: $(find "$ROOT/supabase/migrations" -name '*.sql' | wc -l)"
echo "Edge functions: $(find "$ROOT/supabase/functions" -name 'index.ts' | wc -l)"
echo "Workflows: $(find "$ROOT/.github/workflows" -name '*.yml' | wc -l)"
if grep -rIn "service_role" "$ROOT/web-dashboard/src" "$ROOT/android/app/src/main/java" 2>/dev/null; then
  echo "WARNING: service_role reference found in client code"; exit 1
else
  echo "OK: no service_role key in client code"
fi
if grep -rInE "(eyJ[A-Za-z0-9_-]{20,}|bot[0-9]{8,}:)" "$ROOT" --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist --exclude='*.zip' 2>/dev/null; then
  echo "WARNING: possible hardcoded credential"; exit 1
else
  echo "OK: no obvious hardcoded API keys/tokens"
fi
echo "Verification complete"
