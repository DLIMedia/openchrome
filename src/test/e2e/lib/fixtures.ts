import { test as base, chromium, expect, type BrowserContext, type Page, type Worker } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { McpClient } from './mcp-client'
import { BIN, EXTENSION_DIR, TESTBED } from './paths'

export interface OpenChromeEnv {
  context: BrowserContext
  sw: Worker
  mcp: McpClient
  runtimeDir: string
  env: NodeJS.ProcessEnv
}

export interface TestbedPage {
  page: Page
  tabId: number
  url: string
}

async function serviceWorker(context: BrowserContext): Promise<Worker> {
  const existing = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'))
  return existing ?? (await context.waitForEvent('serviceworker'))
}

export interface LaunchOptions {
  viewport?: { width: number; height: number }
  deviceScaleFactor?: number
  /** Defaults to skipping permission checks; the permissions spec uses "ask". */
  permissionMode?: 'ask' | 'follow_a_plan' | 'skip_all_permission_checks'
}

/** Launches Chromium with the unpacked extension and an isolated native host. */
export async function launchOpenChrome(opts: LaunchOptions = {}): Promise<OpenChromeEnv> {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'openchrome-e2e-'))
  const profile = path.join(base, 'profile')
  const runtimeDir = path.join(base, 'rt')
  fs.mkdirSync(runtimeDir, { mode: 0o700 })
  // Chromium reads per-profile native host manifests from <user-data-dir>/NativeMessagingHosts.
  execFileSync(BIN, ['install', '--manifest-dir', path.join(profile, 'NativeMessagingHosts'), '--binary', BIN])
  const env = { ...process.env, OPENCHROME_RUNTIME_DIR: runtimeDir, OPENCHROME_LOG_DIR: runtimeDir }
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: process.env.HEADED !== '1',
    viewport: opts.viewport ?? { width: 1280, height: 800 },
    deviceScaleFactor: opts.deviceScaleFactor,
    args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    env,
  })
  const sw = await serviceWorker(context)
  await expect
    .poll(async () => (await sw.evaluate(() => chrome.storage.session.get('connection'))).connection?.connected, {
      message: 'extension never connected to the native host',
      timeout: 15_000,
    })
    .toBe(true)
  const mode = opts.permissionMode ?? 'skip_all_permission_checks'
  await sw.evaluate(async (m) => {
    const cur = ((await chrome.storage.local.get('settings')).settings ?? {}) as Record<string, unknown>
    await chrome.storage.local.set({ settings: { ...cur, permissionMode: m } })
  }, mode)
  const mcp = new McpClient(BIN, env)
  await mcp.initialize()
  return { context, sw, mcp, runtimeDir, env }
}

export async function closeOpenChrome(oc: OpenChromeEnv): Promise<void> {
  oc.mcp.close()
  await oc.context.close()
}

/** Finds the chrome.tabs ID for a Playwright page by its unique URL. */
export async function tabIdOf(oc: OpenChromeEnv, page: Page): Promise<number> {
  const url = page.url()
  let id: number | undefined
  await expect
    .poll(async () => {
      id = await oc.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, url)
      return id
    })
    .toBeTruthy()
  return id!
}

let seq = 0

/** Opens a testbed page in a new tab with a unique query string. */
export async function openTestbed(oc: OpenChromeEnv, pagePath: string, origin = TESTBED): Promise<TestbedPage> {
  const page = await oc.context.newPage()
  const sep = pagePath.includes('?') ? '&' : '?'
  const url = `${origin}/${pagePath.replace(/^\//, '')}${sep}e2e=${Date.now()}-${++seq}`
  await page.goto(url)
  await page.bringToFront()
  await page.waitForFunction(() => Boolean((window as any).__testbed), undefined, { timeout: 10_000 })
  return { page, tabId: await tabIdOf(oc, page), url: page.url() }
}

export async function testbedState(page: Page): Promise<any> {
  return page.evaluate(() => (window as any).__testbed.getState())
}

export async function testbedEvents(page: Page, type?: string, target?: string): Promise<any[]> {
  return page.evaluate(
    ([t, g]) => (window as any).__testbed.events.filter((e: any) => (!t || e.type === t) && (!g || e.target === g)),
    [type, target] as const,
  )
}

/** Finds an element ref in read_page output by matching its line. */
export async function refOf(oc: OpenChromeEnv, tabId: number, pattern: RegExp, filter: 'all' | 'interactive' = 'all'): Promise<string> {
  const out = await oc.mcp.ok('read_page', { tabId, filter, depth: 60, max_chars: 400000 })
  const line = out.text.split('\n').find((l) => pattern.test(l))
  if (!line) throw new Error(`no read_page line matches ${pattern}:\n${out.text.slice(0, 3000)}`)
  const m = /\[(ref_\d+)\]/.exec(line)
  if (!m) throw new Error(`line has no ref: ${line}`)
  return m[1]
}

/** Center of a testbed element in CSS pixels (scrolls it into view first). */
export async function centerOf(page: Page, testid: string): Promise<[number, number]> {
  const loc = page.locator(`[data-testid="${testid}"]`).first()
  await loc.scrollIntoViewIfNeeded()
  const b = await loc.boundingBox()
  if (!b) throw new Error(`no box for ${testid}`)
  return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]
}

/** Sets extension settings through chrome.storage (used to configure permissions). */
export async function setSettings(oc: OpenChromeEnv, patch: Record<string, unknown>): Promise<void> {
  await oc.sw.evaluate(async (p) => {
    const cur = ((await chrome.storage.local.get('settings')).settings ?? {}) as Record<string, unknown>
    await chrome.storage.local.set({ settings: { ...cur, ...p } })
  }, patch)
}

/** Worker-scoped OpenChrome browser shared by all tests in a file. */
export const test = base.extend<{ fresh: void }, { oc: OpenChromeEnv }>({
  oc: [
    async ({}, use) => {
      const oc = await launchOpenChrome()
      await use(oc)
      await closeOpenChrome(oc)
    },
    { scope: 'worker' },
  ],
})

export { expect }
