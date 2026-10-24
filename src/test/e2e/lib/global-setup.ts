import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { BIN, EXTENSION_DIR, REPO_ROOT } from './paths'

// Builds the Go binary, the extension and the testbed SPA once per run.
// Set E2E_SKIP_BUILD=1 to reuse existing builds.
export default function globalSetup(): void {
  if (process.env.E2E_SKIP_BUILD === '1' && fs.existsSync(BIN) && fs.existsSync(EXTENSION_DIR)) return
  const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { cwd: REPO_ROOT, stdio: 'inherit' })
  run('go', ['build', '-o', BIN, './cmd/openchrome'])
  run('pnpm', ['--dir', 'apps/extension', 'build'])
  if (fs.existsSync(`${REPO_ROOT}/testbed/spa/package.json`)) run('pnpm', ['--dir', 'testbed/spa', 'build'])
}
