import { chmodSync, existsSync, writeFileSync } from 'node:fs';

if (existsSync('dist/cli.js')) {
  writeFileSync('dist/qa-browser', `#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
exec node "$DIR/cli.js" "$@"
`);
  chmodSync('dist/qa-browser', 0o755);
}
