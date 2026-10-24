import fs from 'node:fs'
import { test, expect, openTestbed, setSettings, testbedState, centerOf, type OpenChromeEnv } from '../lib/fixtures'
import { EXTENSION_ID } from '../lib/paths'

async function storage(oc: OpenChromeEnv, items: Record<string, unknown>) {
  await oc.sw.evaluate((i) => chrome.storage.local.set(i), items)
}

const get = (oc: OpenChromeEnv, key: string) => oc.sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key)

test.describe('find with a model', () => {
  test.beforeEach(async ({ oc }) => setSettings(oc, { permissionMode: 'skip_all_permission_checks' }))
  test.afterEach(async ({ oc }) => storage(oc, { agentSettings: { provider: '' }, mockComplete: '' }))

  test('uses the configured model to pick elements', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    await storage(oc, { agentSettings: { provider: 'mock' }, mockComplete: '{{ref:textbox "Email address}} | the email field', mockLog: [] })
    const r = await oc.mcp.ok('find', { tabId, query: 'where do I put my e-mail' })
    expect(r.text).toMatch(/^1 match, best first:\nref_\d+ \| textbox "Email address \*" \| \(\d+, \d+\) \| the email field$/)
    const log = (await get(oc, 'mockLog')) as any[]
    expect(log[0].complete).toContain('Find: where do I put my e-mail')
  })

  test('a model reply of NONE means no matches', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    await storage(oc, { agentSettings: { provider: 'mock' }, mockComplete: 'NONE' })
    expect((await oc.mcp.ok('find', { tabId, query: 'a unicorn' })).text).toMatch(/^No elements match/)
  })
})

test.describe('GIF recording', () => {
  test.beforeEach(async ({ oc }) => setSettings(oc, { permissionMode: 'skip_all_permission_checks' }))

  test('records actions and exports an animated GIF', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    expect((await oc.mcp.ok('gif_creator', { tabId, action: 'start_recording' })).text).toMatch(/^Recording tab/)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'click-counter') })
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'click-counter') })
    await oc.mcp.ok('computer', { tabId, action: 'scroll', coordinate: [10, 400], scroll_direction: 'down' })
    expect((await oc.mcp.ok('gif_creator', { tabId, action: 'stop_recording' })).text).toMatch(/^Stopped recording: 5 frames/)
    const exported = await oc.mcp.ok('gif_creator', { tabId, action: 'export', download: true, filename: 'e2e-recording.gif' })
    expect(exported.text).toMatch(/^Exported a 5-frame GIF \(\d+x\d+, \d+ kB; imageId (img_\d+)\)\. Saved to Downloads as e2e-recording\.gif/)

    const downloadId = Number(/download (\d+)/.exec(exported.text)![1])
    const item = async () => (await oc.sw.evaluate((id) => chrome.downloads.search({ id }), downloadId))[0]
    await expect.poll(async () => (await item())?.state).toBe('complete')
    const d = await item()
    expect(d.mime).toBe('image/gif')
    if (d.filename && fs.existsSync(d.filename)) expect(fs.readFileSync(d.filename).subarray(0, 6).toString()).toBe('GIF89a')

    // The GIF decodes in the browser with the expected size.
    const imageId = /imageId (img_\d+)/.exec(exported.text)![1]
    const up = await openTestbed(oc, 'upload.html')
    await oc.mcp.ok('upload_image', { tabId: up.tabId, imageId, coordinate: await centerOf(up.page, 'drop-zone') })
    const dropped = (await testbedState(up.page)).custom.upload.dropped[0]
    expect(dropped.type).toBe('image/gif')
  })

  test('export without frames is explained', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await oc.mcp.ok('gif_creator', { tabId, action: 'clear' })
    expect((await oc.mcp.call('gif_creator', { tabId, action: 'export' })).text).toMatch(/^\[invalid_args\] No recorded frames/)
  })
})

test.describe('shortcuts', () => {
  const shortcut = { id: 'sc_test', command: 'fill-name', name: 'Fill my name', prompt: 'Type Ada Lovelace into the Full name field.', isWorkflow: false, createdAt: 1, updatedAt: 1 }
  test.beforeEach(async ({ oc }) => {
    await setSettings(oc, { permissionMode: 'skip_all_permission_checks' })
    await storage(oc, { shortcuts: [shortcut] })
  })

  test('MCP agents can list and run saved shortcuts', async ({ oc }) => {
    const list = JSON.parse((await oc.mcp.ok('shortcuts_list')).text)
    expect(list).toEqual([expect.objectContaining({ id: 'sc_test', command: 'fill-name', name: 'Fill my name' })])
    const run = await oc.mcp.ok('shortcuts_execute', { command: 'fill-name' })
    expect(run.text).toContain('Type Ada Lovelace into the Full name field.')
    expect((await oc.mcp.call('shortcuts_execute', { command: 'nope' })).text).toMatch(/^\[invalid_args\] No shortcut "nope"/)
  })

  test('/command in the side panel expands to the saved prompt', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    await storage(oc, { agentSettings: { provider: 'mock' }, mockScript: [{ text: 'On it.' }], mockLog: [] })
    const panel = await oc.context.newPage()
    await panel.goto(`chrome-extension://${EXTENSION_ID}/sidepanel.html?tabId=${tabId}`)
    const box = panel.getByRole('textbox', { name: 'Message' })
    await box.fill('/fi')
    await panel.getByRole('option', { name: /\/fill-name/ }).click()
    await expect(box).toHaveValue('/fill-name ')
    await box.press('End')
    await box.type('quickly')
    await box.press('Enter')
    await expect(panel.getByTestId('assistant-text')).toContainText('On it.')
    const log = (await get(oc, 'mockLog')) as any[]
    expect(log[0].messages[0].content[0].text).toBe('Type Ada Lovelace into the Full name field.\n\nAdditional details: quickly')
    await panel.close()
  })

  test('recording a workflow in the panel saves it as a shortcut', async ({ oc }) => {
    await storage(oc, { shortcuts: [], agentSettings: { provider: '' } })
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const panel = await oc.context.newPage()
    await panel.goto(`chrome-extension://${EXTENSION_ID}/sidepanel.html?tabId=${tabId}`)
    await panel.getByRole('button', { name: 'Record' }).click()
    await expect(panel.getByTestId('recording-banner')).toBeVisible()
    await page.bringToFront()
    await page.locator('[data-testid="full-name"]').fill('Grace Hopper')
    await page.locator('[data-testid="password"]').fill('secret-password')
    await page.locator('[data-testid="country"]').selectOption('ca')
    await page.locator('[data-testid="terms"]').check()
    await page.locator('[data-testid="submit-btn"]').click()
    await page.waitForTimeout(300)
    await panel.bringToFront()
    await panel.getByRole('button', { name: 'Stop recording' }).click()
    const draft = panel.getByTestId('workflow-draft')
    await expect(draft).toBeVisible()
    const instructions = await draft.getByLabel('Instructions').inputValue()
    expect(instructions).toContain('Go to http://localhost:8700/forms.html')
    expect(instructions).toContain('Set textbox "Full name *" to "Grace Hopper"')
    expect(instructions).toContain('Set combobox "Country *" to "Canada"')
    expect(instructions).toContain('(password hidden)')
    expect(instructions).not.toContain('secret-password')
    expect(instructions).toMatch(/Click button "Save profile"/)
    await draft.getByLabel('Name', { exact: true }).fill('Profile setup')
    await draft.getByLabel('Command', { exact: true }).fill('profile-setup')
    await draft.getByRole('button', { name: 'Save as /profile-setup' }).click()
    await expect(draft).toHaveCount(0)
    const saved = (await get(oc, 'shortcuts')) as any[]
    expect(saved).toEqual([expect.objectContaining({ command: 'profile-setup', name: 'Profile setup', isWorkflow: true })])
    await panel.close()
  })

  test('shortcuts run in the background and are saved to history', async ({ oc }) => {
    await storage(oc, {
      agentSettings: { provider: 'mock' },
      mockLog: [],
      mockComplete: '',
      shortcuts: [{ ...shortcut, schedule: { enabled: false, frequency: 'daily', time: '09:00', startUrl: 'http://localhost:8700/forms.html' } }],
      mockScript: [
        { toolCalls: [{ name: 'find', input: { query: 'Full name' } }] },
        { toolCalls: [{ name: 'form_input', input: { ref: '{{ref:textbox "Full name}}', value: 'Ada Lovelace' } }] },
        { text: 'Filled in the name.' },
      ],
    })
    const options = await oc.context.newPage()
    await options.goto(`chrome-extension://${EXTENSION_ID}/options.html#shortcuts`)
    await options.getByRole('button', { name: 'Run now' }).click()
    await expect(options.getByText('/fill-name: Filled in the name.')).toBeVisible({ timeout: 30_000 })
    const formTab = oc.context.pages().filter((p) => p.url() === 'http://localhost:8700/forms.html').at(-1)
    expect(formTab).toBeTruthy()
    expect(await formTab!.locator('[data-testid="full-name"]').inputValue()).toBe('Ada Lovelace')
    const sessions = (await get(oc, 'sessions')) as any[]
    expect(sessions[0].title).toBe('Fill my name')
    await options.close()
  })

  test('saving a schedule registers an alarm', async ({ oc }) => {
    await storage(oc, { shortcuts: [] })
    const options = await oc.context.newPage()
    await options.goto(`chrome-extension://${EXTENSION_ID}/options.html#shortcuts`)
    await options.getByRole('button', { name: 'New shortcut' }).click()
    await options.getByLabel('Name').fill('Morning check')
    await options.getByLabel('Instructions').fill('Open the dashboard and summarize it.')
    await options.getByLabel('Run automatically').check()
    await options.getByLabel('Frequency').selectOption('weekly')
    await options.getByLabel('Weekday').selectOption('Monday')
    await options.getByLabel('Time').fill('07:30')
    await options.getByRole('button', { name: 'Save' }).click()
    await expect(options.getByRole('cell', { name: /weekly at 07:30/ })).toBeVisible()
    await expect.poll(async () => (await oc.sw.evaluate(() => chrome.alarms.getAll())).map((a) => a.name)).toContainEqual(expect.stringMatching(/^shortcut:sc_/))
    const [alarm] = (await oc.sw.evaluate(() => chrome.alarms.getAll())).filter((a) => a.name.startsWith('shortcut:'))
    const when = new Date(alarm.scheduledTime)
    expect(when.getDay()).toBe(1)
    expect(`${when.getHours()}:${when.getMinutes()}`).toBe('7:30')
    await options.close()
  })
})

test.describe('diagnostics', () => {
  test('the diagnostics page shows connection and tool stats', async ({ oc }) => {
    await setSettings(oc, { permissionMode: 'skip_all_permission_checks' })
    const { tabId } = await openTestbed(oc, 'index.html')
    await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
    const page = await oc.context.newPage()
    await page.goto(`chrome-extension://${EXTENSION_ID}/options.html#diagnostics`)
    await expect(page.getByTestId('diag-connection')).toContainText('connected (CLI v0.1.0)')
    await expect(page.getByRole('cell', { name: 'computer' })).toBeVisible()
    await expect(page.getByText(`Tab ${tabId}:`)).toBeVisible()
    await page.getByRole('button', { name: 'Detach from all tabs' }).click()
    await expect(page.getByText('OpenChrome is not attached to any tab.')).toBeVisible()
    await page.close()
  })
})
