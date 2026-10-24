import { test, expect, openTestbed, setSettings, testbedState, type OpenChromeEnv } from '../lib/fixtures'
import { EXTENSION_ID } from '../lib/paths'

// The side panel agent driven by the scripted mock provider. The panel page is
// opened in a tab with ?tabId= so it works on a specific testbed tab.

async function useMock(oc: OpenChromeEnv, script: unknown[]) {
  await oc.sw.evaluate(async (s) => {
    const cur = ((await chrome.storage.local.get('agentSettings')).agentSettings ?? {}) as Record<string, unknown>
    await chrome.storage.local.set({ agentSettings: { ...cur, provider: 'mock' }, mockScript: s, mockLog: [] })
  }, script)
}

async function openPanel(oc: OpenChromeEnv, tabId: number) {
  const panel = await oc.context.newPage()
  await panel.goto(`chrome-extension://${EXTENSION_ID}/sidepanel.html?tabId=${tabId}`)
  await panel.getByRole('textbox', { name: 'Message' }).waitFor()
  return panel
}

async function ask(panel: import('@playwright/test').Page, text: string) {
  await panel.getByRole('textbox', { name: 'Message' }).fill(text)
  await panel.getByRole('textbox', { name: 'Message' }).press('Enter')
}

const mockLog = (oc: OpenChromeEnv) => oc.sw.evaluate(async () => (await chrome.storage.local.get('mockLog')).mockLog as any[])

test.describe('side panel assistant', () => {
  test.beforeEach(async ({ oc }) => setSettings(oc, { permissionMode: 'skip_all_permission_checks' }))

  test('asks for setup when no provider is configured', async ({ oc }) => {
    await oc.sw.evaluate(() => chrome.storage.local.set({ agentSettings: { provider: '' } }))
    const { tabId } = await openTestbed(oc, 'index.html')
    const panel = await openPanel(oc, tabId)
    await expect(panel.getByRole('heading', { name: 'Set up the assistant' })).toBeVisible()
    await panel.close()
  })

  test('runs a multi-step task with tools and reports back', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    await useMock(oc, [
      { text: "I'll look at the form first.", toolCalls: [{ name: 'read_page', input: { filter: 'interactive' } }] },
      {
        toolCalls: [
          { name: 'form_input', input: { ref: '{{ref:textbox "Full name}}', value: 'Ada Lovelace' } },
          { name: 'form_input', input: { ref: '{{ref:textbox "Email address}}', value: 'ada@example.com' } },
        ],
      },
      { toolCalls: [{ name: 'computer', input: { action: 'screenshot' } }] },
      { text: 'I filled in your **name** and email.' },
    ])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'Fill in my name and email')
    await expect(panel.locator('[data-testid="agent-status"][data-status="done"]')).toHaveCount(1, { timeout: 30_000 })

    const s = await testbedState(page)
    expect(s.controls['full-name'].value).toBe('Ada Lovelace')
    expect(s.controls.email.value).toBe('ada@example.com')

    await expect(panel.getByTestId('user-message')).toHaveText('Fill in my name and email')
    await expect(panel.getByTestId('tool-row')).toHaveCount(4)
    await expect(panel.locator('[data-tool="form_input"]').first()).toContainText('Set textbox "Full name *" to "Ada Lovelace"')
    await expect(panel.locator('.tool-image')).toHaveCount(1)
    await expect(panel.getByTestId('assistant-text').last()).toContainText('I filled in your name and email.')
    await expect(panel.locator('strong', { hasText: 'name' })).toBeVisible()

    const log = await mockLog(oc)
    expect(log).toHaveLength(4)
    expect(log[0].system).toContain(`Current tab: tabId ${tabId}`)
    expect(log[0].tools).toContain('computer')
    // The tool result went back to the model, and the tab was filled in for it.
    const toolResult = log[1].messages.at(-1).content[0]
    expect(toolResult.type).toBe('tool_result')
    expect(JSON.stringify(toolResult.content)).toContain('textbox \\"Full name *\\"')
    await panel.close()
  })

  test('tool errors are shown and sent back to the model', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await useMock(oc, [{ toolCalls: [{ name: 'form_input', input: { ref: 'ref_9999', value: 'x' } }] }, { text: 'That element does not exist.' }])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'Try a bad ref')
    await expect(panel.locator('.tool-error')).toContainText('[element_not_found]')
    await expect(panel.getByTestId('assistant-text').last()).toContainText('does not exist')
    const log = await mockLog(oc)
    expect(log[1].messages.at(-1).content[0].isError).toBe(true)
    await panel.close()
  })

  test('permission prompts appear inline in the panel', async ({ oc }) => {
    await setSettings(oc, { permissionMode: 'ask' })
    await oc.sw.evaluate(() => chrome.storage.local.set({ grants: [] }))
    const { tabId } = await openTestbed(oc, 'article.html')
    await useMock(oc, [{ toolCalls: [{ name: 'get_page_text', input: {} }] }, { text: 'Summarized.' }])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'Summarize this page')
    const prompt = panel.locator('section.prompt')
    await expect(prompt).toContainText('The OpenChrome assistant wants to read pages on localhost')
    expect(oc.context.pages().some((p) => p.url().includes('approve.html'))).toBe(false)
    await prompt.getByRole('button', { name: 'Allow once' }).click()
    await expect(panel.getByTestId('assistant-text').last()).toContainText('Summarized.')
    await expect(panel.locator('[data-tool="get_page_text"] .tool-result')).toContainText('Title:')
    await panel.close()
  })

  test('Stop cancels a running task', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await useMock(oc, [{ delayMs: 15000, text: 'too late' }])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'Do something slow')
    await expect(panel.getByRole('button', { name: 'Stop' })).toBeVisible()
    await panel.getByRole('button', { name: 'Stop' }).click()
    await expect(panel.locator('[data-testid="agent-status"]')).toHaveAttribute('data-status', 'stopped')
    await expect(panel.getByRole('button', { name: 'Send' })).toBeVisible()
    await panel.close()
  })

  test('only navigation tools are offered on browser pages', async ({ oc }) => {
    const page = await oc.context.newPage()
    await page.goto('chrome://version')
    const [tab] = await oc.sw.evaluate(() => chrome.tabs.query({ url: 'chrome://version/' }))
    await useMock(oc, [{ text: 'ok' }])
    const panel = await openPanel(oc, tab.id!)
    await ask(panel, 'hello')
    await expect(panel.getByTestId('assistant-text')).toContainText('ok')
    const log = await mockLog(oc)
    expect(log[0].tools.sort()).toEqual(['navigate', 'tabs_context', 'tabs_create', 'update_plan'])
    expect(log[0].system).toContain('cannot be read or controlled')
    await panel.close()
    await page.close()
  })

  test('chats are saved and can be reopened', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await useMock(oc, [{ text: 'Remembered.' }])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'Please remember this conversation')
    await expect(panel.getByTestId('assistant-text')).toContainText('Remembered.')
    await panel.getByRole('button', { name: 'New' }).click()
    await expect(panel.getByTestId('user-message')).toHaveCount(0)
    await panel.getByRole('button', { name: 'History' }).click()
    await panel.getByRole('button', { name: /Please remember this conversation/ }).click()
    await expect(panel.getByTestId('assistant-text')).toContainText('Remembered.')
    await panel.close()
  })

  test('follow-up turns keep the conversation', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await useMock(oc, [{ text: 'First answer.' }, { text: 'Second answer.' }])
    const panel = await openPanel(oc, tabId)
    await ask(panel, 'one')
    await expect(panel.getByTestId('assistant-text')).toContainText('First answer.')
    await ask(panel, 'two')
    await expect(panel.getByTestId('assistant-text').last()).toContainText('Second answer.')
    const log = await mockLog(oc)
    expect(log[1].messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user'])
    await panel.close()
  })
})
