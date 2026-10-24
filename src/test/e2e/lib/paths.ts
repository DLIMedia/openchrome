import path from 'node:path'

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
export const BIN = path.join(REPO_ROOT, 'test/e2e/.bin/openchrome')
export const EXTENSION_DIR = path.join(REPO_ROOT, 'apps/extension/dist')
export const EXTENSION_ID = 'ljohjnkpnajohkcndhgjdlcbhohjpnkl'
export const TESTBED = 'http://localhost:8700'
export const TESTBED_OTHER = 'http://127.0.0.1:8700'
