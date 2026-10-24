import { test as base, expect, type Page } from '@playwright/test'
import { launchOpenChrome, closeOpenChrome, openTestbed, refOf, setSettings, testbedState, type OpenChromeEnv } from '../lib/fixtures'
import { TESTBED_OTHER } from '../lib/paths'

// These tests run their own browser in "ask" mode and answer prompts by
// clicking the approval window, like a user would.
const test = base.extend<{}, { oc: OpenChromeEnv }>({
  oc: [
    async ({}, use) => {
      const oc = await launchOpenChrome({ permissionMode: 'ask' })
      await use(oc)
      await closeOpenChrome(oc)
    },
    { scope: 'worker' },
  ],
})

async function reset(oc: OpenChromeEnv, patch: Record<string, unknown> = {}) {
  await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [], audit: [] }))
  await setSettings(oc, { permissionMode: 'ask', blockedDomains: [], forcePromptDomains: [], promptTimeoutSec: 60, ...patch })
}

async function nextPrompt(oc: OpenChromeEnv): Promise<Page> {
  const existing = oc.context.pages().find((p) => p.url().includes('/approve.html'))
  const page = existing ?? (await oc.context.waitForEvent('page', { predicate: (p) => p.url().includes('/approve.html'), timeout: 15_000 }))
  await page.waitForSelector('section.prompt')
  return page
}

/** Starts a tool call, answers the prompt with the given button, returns the result. */
async function callAnswering(oc: OpenChromeEnv, tool: string, args: Record<string, unknown>, button: string, opts: { allSite?: boolean } = {}) {
  const call = oc.mcp.call(tool, args)
  const prompt = await nextPrompt(oc)
  const summary = (await prompt.locator('section.prompt').innerText()).replace(/\s+/g, ' ')
  if (opts.allSite) await prompt.getByRole('checkbox').check()
  await prompt.getByRole('button', { name: button, exact: true }).click()
  return { result: await call, summary }
}

test.describe.configure({ mode: 'serial' })

test.describe('permissions: ask mode', () => {
  test.beforeEach(async ({ oc }) => reset(oc))

  test('deny returns permission_denied and is audited', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const { result, summary } = await callAnswering(oc, 'read_page', { tabId }, 'Deny')
    expect(summary).toContain('wants to read pages on localhost')
    expect(result.isError).toBe(true)
    expect(result.text).toMatch(/^\[permission_denied\] The user declined/)
    const audit = await oc.sw.evaluate(async () => (await chrome.storage.local.get('audit')).audit)
    expect(audit.at(-1)).toMatchObject({ domain: 'localhost', decision: 'denied', via: 'prompt', tool: 'read_page' })
  })

  test('the prompt names the MCP client', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const { summary } = await callAnswering(oc, 'read_page', { tabId }, 'Deny')
    expect(summary).toMatch(/^Allow this action\? e2e wants to/)
  })

  test('allow once works for one call only', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const first = await callAnswering(oc, 'get_page_text', { tabId }, 'Allow once')
    expect(first.result.isError).toBe(false)
    const second = await callAnswering(oc, 'get_page_text', { tabId }, 'Deny')
    expect(second.result.isError).toBe(true)
  })

  test('always allow stores a grant for that action type and domain only', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await callAnswering(oc, 'read_page', { tabId }, 'Always allow on this site')
    // Reading no longer prompts.
    expect((await oc.mcp.call('read_page', { tabId })).isError).toBe(false)
    const grants = await oc.sw.evaluate(async () => (await chrome.storage.local.get('grants')).grants)
    expect(grants).toEqual([expect.objectContaining({ domain: 'localhost', type: 'READ_PAGE_CONTENT' })])
    // Clicking is a different permission and still asks.
    const ref = await refOf(oc, tabId, /button "Click me"/)
    const click = await callAnswering(oc, 'computer', { tabId, action: 'left_click', ref }, 'Allow once')
    expect(click.summary).toContain('wants to click on localhost')
    expect((await testbedState(page)).custom.interactions.clicks).toBe(1)
    // The other origin is a different site.
    const other = await openTestbed(oc, 'forms.html', TESTBED_OTHER)
    const r = await callAnswering(oc, 'read_page', { tabId: other.tabId }, 'Deny')
    expect(r.summary).toContain('127.0.0.1')
  })

  test('"every kind of action" grants the whole site; revoking removes it', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'interactions.html')
    await callAnswering(oc, 'read_page', { tabId }, 'Always allow on this site', { allSite: true })
    const ref = await refOf(oc, tabId, /button "Click me"/)
    expect((await oc.mcp.call('computer', { tabId, action: 'left_click', ref })).isError).toBe(false)
    await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [] }))
    const again = await callAnswering(oc, 'read_page', { tabId }, 'Deny')
    expect(again.result.isError).toBe(true)
  })

  test('blocked domains are refused without asking', async ({ oc }) => {
    await reset(oc, { blockedDomains: ['localhost'] })
    const { tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.call('read_page', { tabId })
    expect(r.text).toMatch(/^\[blocked_domain\] localhost is blocked/)
    expect(oc.context.pages().some((p) => p.url().includes('approve.html'))).toBe(false)
  })

  test('force-prompt domains always ask and offer no "always allow"', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [{ domain: 'localhost', type: '*', createdAt: 0, source: 'test' }] }))
    await setSettings(oc, { forcePromptDomains: ['*.localhost', 'localhost'] })
    const call = oc.mcp.call('read_page', { tabId })
    const prompt = await nextPrompt(oc)
    await expect(prompt.getByRole('button', { name: 'Always allow on this site' })).toHaveCount(0)
    await expect(prompt.locator('.warn')).toContainText('always ask')
    await prompt.getByRole('button', { name: 'Allow once' }).click()
    expect((await call).isError).toBe(false)
  })

  test('typing into a password field always asks and hides the value', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [{ domain: 'localhost', type: '*', createdAt: 0, source: 'test' }] }))
    const ref = await refOf(oc, tabId, /textbox "Password/)
    const { result, summary } = await callAnswering(oc, 'form_input', { tabId, ref, value: 'correct horse' }, 'Allow once')
    expect(summary).toContain('sensitive field (password)')
    expect(summary).not.toContain('correct horse')
    expect(result.isError).toBe(false)
    expect(await page.locator('[data-testid="password"]').inputValue()).toBe('correct horse')
    // Ordinary fields use the grant.
    const name = await refOf(oc, tabId, /textbox "Full name/)
    expect((await oc.mcp.call('form_input', { tabId, ref: name, value: 'x' })).isError).toBe(false)
  })

  test('navigating to another site asks for that site', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const { result, summary } = await callAnswering(oc, 'navigate', { tabId, url: `${TESTBED_OTHER}/index.html` }, 'Allow once')
    expect(summary).toContain('wants to visit 127.0.0.1')
    expect(summary).toContain('This leaves localhost')
    expect(result.isError).toBe(false)
  })

  test('closing the approval window denies', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const call = oc.mcp.call('read_page', { tabId })
    const prompt = await nextPrompt(oc)
    await prompt.close()
    expect((await call).text).toMatch(/^\[permission_denied\]/)
  })

  test('unanswered prompts time out as denied', async ({ oc }) => {
    await reset(oc, { promptTimeoutSec: 2 })
    const { tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.call('read_page', { tabId })
    expect(r.text).toMatch(/^\[permission_denied\] The user did not answer/)
  })

  test('a slow answer does not make the MCP call time out', async ({ oc }) => {
    test.setTimeout(90_000)
    const { tabId } = await openTestbed(oc, 'forms.html')
    // read_console_messages has a 20 second tool timeout.
    const call = oc.mcp.call('read_console_messages', { tabId })
    const prompt = await nextPrompt(oc)
    await prompt.waitForTimeout(24_000)
    await prompt.getByRole('button', { name: 'Allow once' }).click()
    expect((await call).isError).toBe(false)
  })

  test('the action is cancelled if the page changes site while the prompt is open', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [{ domain: 'localhost', type: 'READ_PAGE_CONTENT', createdAt: 0, source: 'test' }] }))
    const ref = await refOf(oc, tabId, /button "Click me"/)
    const call = oc.mcp.call('computer', { tabId, action: 'left_click', ref })
    const prompt = await nextPrompt(oc)
    await page.goto(`${TESTBED_OTHER}/index.html`)
    await prompt.getByRole('button', { name: 'Allow once' }).click()
    expect((await call).text).toMatch(/^\[domain_changed\] The tab moved from localhost to 127\.0\.0\.1/)
  })
})

test.describe('permissions: follow a plan', () => {
  test.beforeEach(async ({ oc }) => reset(oc, { permissionMode: 'follow_a_plan' }))

  test('actions need an approved plan, which then covers its domains', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const before = await oc.mcp.call('read_page', { tabId })
    expect(before.text).toMatch(/^\[permission_denied\] localhost is not part of an approved plan. Call update_plan/)

    const call = oc.mcp.call('update_plan', { domains: ['localhost'], approach: ['Read the form', 'Fill in the name'] })
    const prompt = await nextPrompt(oc)
    await expect(prompt.getByTestId('plan-domains')).toContainText('localhost')
    await expect(prompt.locator('ol')).toContainText('Fill in the name')
    await prompt.getByRole('button', { name: 'Approve plan' }).click()
    expect((await call).text).toMatch(/^Plan approved/)

    expect((await oc.mcp.call('read_page', { tabId })).isError).toBe(false)
    const other = await openTestbed(oc, 'forms.html', TESTBED_OTHER)
    expect((await oc.mcp.call('read_page', { tabId: other.tabId })).text).toMatch(/not part of an approved plan/)
  })

  test('rejecting the plan is reported', async ({ oc }) => {
    const call = oc.mcp.call('update_plan', { domains: ['example.com'], approach: ['Do things'] })
    const prompt = await nextPrompt(oc)
    await prompt.getByRole('button', { name: 'Reject' }).click()
    expect((await call).text).toMatch(/^\[permission_denied\] The user did not approve the plan/)
  })
})

test.describe('permissions: settings UI', () => {
  test('the options page lists grants, revokes them and shows history', async ({ oc }) => {
    await reset(oc)
    await oc.sw.evaluate(() =>
      chrome.storage.local.set({
        grants: [{ domain: 'example.com', type: 'CLICK', createdAt: Date.now(), source: 'test' }],
        audit: [{ at: Date.now(), tool: 'read_page', domain: 'example.com', type: 'READ_PAGE_CONTENT', decision: 'denied', via: 'prompt', source: 'test' }],
      }),
    )
    const page = await oc.context.newPage()
    await page.goto(`chrome-extension://${oc.sw.url().split('/')[2]}/options.html#permissions`)
    await expect(page.getByRole('cell', { name: 'example.com' }).first()).toBeVisible()
    await expect(page.getByRole('cell', { name: 'denied' })).toBeVisible()
    await page.getByRole('button', { name: 'Revoke', exact: true }).click()
    await expect(page.getByText('No sites are always allowed.')).toBeVisible()
    await page.getByLabel('Skip all permission checks').check()
    await expect(page.locator('.banner')).toContainText('Permission checks are off')
    const s = await oc.sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings)
    expect(s.permissionMode).toBe('skip_all_permission_checks')
    await page.close()
  })
})
