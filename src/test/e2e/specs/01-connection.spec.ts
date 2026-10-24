import { execFileSync } from 'node:child_process'
import { test, expect, openTestbed } from '../lib/fixtures'
import { BIN, EXTENSION_ID } from '../lib/paths'

test.describe('walking skeleton', () => {
  test('extension loads with the pinned ID and connects to the native host', async ({ oc }) => {
    expect(oc.sw.url()).toBe(`chrome-extension://${EXTENSION_ID}/assets/background.js`)
    const status = JSON.parse(execFileSync(BIN, ['status'], { env: oc.env }).toString())
    expect(status.connected).toBe(true)
    expect(status.extension.id).toBe(EXTENSION_ID)
    expect(status.extension.version).toBe('0.1.0')
  })

  test('tools/list serves the embedded schemas', async ({ oc }) => {
    const tools = await oc.mcp.listTools()
    const names = tools.map((t) => t.name)
    for (const name of ['tabs_context', 'tabs_create', 'navigate', 'get_page_text']) expect(names).toContain(name)
  })

  test('tabs_context lists the testbed tab', async ({ oc }) => {
    const { tabId, url } = await openTestbed(oc, 'index.html')
    const ctx = await oc.mcp.json('tabs_context')
    const all = [...ctx.agentTabs, ...ctx.userTabs]
    expect(all.find((t: any) => t.tabId === tabId)?.url).toBe(url)
  })

  test('tabs_create opens a tab in the OpenChrome group and navigate moves it', async ({ oc }) => {
    const created = await oc.mcp.json('tabs_create', { url: 'localhost:8700/forms.html' })
    expect(created.created.url).toBe('http://localhost:8700/forms.html')
    const ctx = await oc.mcp.json('tabs_context')
    expect(ctx.agentTabs.map((t: any) => t.tabId)).toContain(created.created.tabId)

    const nav = await oc.mcp.json('navigate', { tabId: created.created.tabId, url: 'http://localhost:8700/article.html' })
    expect(nav.url).toBe('http://localhost:8700/article.html')
    expect(nav.title).toBeTruthy()

    const back = await oc.mcp.json('navigate', { tabId: created.created.tabId, url: 'back' })
    expect(back.url).toBe('http://localhost:8700/forms.html')
  })

  test('get_page_text extracts the article without page chrome', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'article.html')
    const r = await oc.mcp.ok('get_page_text', { tabId })
    expect(r.text).toMatch(/^Title: /)
    expect(r.text).toContain('Source element: <article')
    expect(r.text).toContain('Lighthouses have guided')
    expect(r.text).toContain('The light still turns.')
    expect(r.text).not.toContain('TB_NOISE')
  })

  test('get_page_text honours max_chars', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'article.html')
    const r = await oc.mcp.ok('get_page_text', { tabId, max_chars: 200 })
    expect(r.text).toContain('Truncated: showing 200 of')
  })

  test('errors are structured', async ({ oc }) => {
    const missing = await oc.mcp.call('get_page_text', { tabId: 999999 })
    expect(missing.isError).toBe(true)
    expect(missing.text).toMatch(/^\[tab_not_found\]/)

    const bad = await oc.mcp.call('navigate', { url: 42 })
    expect(bad.text).toMatch(/^\[invalid_args\]/)

    const page = await oc.context.newPage()
    await page.goto('chrome://version')
    const [tab] = await oc.sw.evaluate(() => chrome.tabs.query({ url: 'chrome://version/' }))
    const restricted = await oc.mcp.call('get_page_text', { tabId: tab.id })
    expect(restricted.text).toMatch(/^\[restricted_page\]/)
    await page.close()
  })

  test('the extension reconnects after the native host dies', async ({ oc }) => {
    const pid = JSON.parse(execFileSync(BIN, ['status'], { env: oc.env }).toString()).hostPid
    process.kill(pid, 'SIGKILL')
    await expect
      .poll(
        () => {
          try {
            const st = JSON.parse(execFileSync(BIN, ['status'], { env: oc.env }).toString())
            return st.connected && st.hostPid !== pid
          } catch {
            return false
          }
        },
        { timeout: 20_000 },
      )
      .toBe(true)
    const ctx = await oc.mcp.json('tabs_context')
    expect(Array.isArray(ctx.userTabs)).toBe(true)
  })
})
