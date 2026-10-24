import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { test, expect, openTestbed, testbedState, centerOf, refOf } from '../lib/fixtures'

test.describe('console and network', () => {
  test('read_console_messages returns logs, errors, exceptions and rejections', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'diagnostics.html')
    // First attach replays messages logged before OpenChrome attached.
    const early = await oc.mcp.ok('read_console_messages', { tabId })
    expect(early.text).toContain('TB_ONLOAD')
    for (const id of ['console-log-btn', 'console-warn-btn', 'console-error-btn', 'throw-btn', 'reject-btn']) {
      await page.locator(`[data-testid="${id}"]`).click()
    }
    await page.waitForTimeout(300)
    const all = await oc.mcp.ok('read_console_messages', { tabId })
    expect(all.text).toMatch(/\[log\] TB_LOG_1/)
    expect(all.text).toMatch(/\[warn\] /)
    expect(all.text).toMatch(/\[error\] TB_ERROR_1/)
    expect(all.text).toMatch(/TB_UNCAUGHT[\s\S]*?\(exception\)/)
    expect(all.text).toMatch(/TB_REJECTION/)

    const errors = await oc.mcp.ok('read_console_messages', { tabId, onlyErrors: true })
    expect(errors.text).not.toContain('[log]')
    const pattern = await oc.mcp.ok('read_console_messages', { tabId, pattern: 'TB_LOG_\\d', clear: true })
    expect(pattern.text).toMatch(/^1 message\./)
    const cleared = await oc.mcp.ok('read_console_messages', { tabId })
    expect(cleared.text).toMatch(/^No matching console messages/)
  })

  test('read_network_requests records status codes, failures and CORS errors', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'diagnostics.html')
    await oc.mcp.ok('read_network_requests', { tabId })
    for (const id of ['fetch-get-btn', 'fetch-post-btn', 'xhr-get-btn', 'fetch-404-btn', 'fetch-500-btn', 'fetch-cors-btn']) {
      await page.locator(`[data-testid="${id}"]`).click()
    }
    await page.waitForTimeout(800)
    const r = await oc.mcp.ok('read_network_requests', { tabId, urlPattern: '/api/' })
    expect(r.text).toMatch(/GET 200 fetch http:\/\/localhost:8700\/api\/echo/)
    expect(r.text).toMatch(/POST 200 fetch .*\/api\/echo/)
    expect(r.text).toMatch(/GET 200 xhr .*\/api\/echo/)
    expect(r.text).toMatch(/GET 404 fetch .*\/api\/status\/404/)
    expect(r.text).toMatch(/GET 500 fetch .*\/api\/status\/500/)
    expect(r.text).toMatch(/FAILED .*cors-fail/)
    const failed = await oc.mcp.ok('read_network_requests', { tabId, onlyFailed: true })
    expect(failed.text).not.toMatch(/ 200 /)
  })
})

test.describe('javascript_tool', () => {
  test('returns values, objects, DOM nodes and supports await', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const js = (text: string) => oc.mcp.call('javascript_tool', { tabId, action: 'javascript_exec', text })
    expect((await js('1 + 2')).text).toBe('3')
    expect((await js('document.title')).text).toBe('"Forms — OpenChrome Testbed"')
    expect(JSON.parse((await js('({ a: [1, 2], b: { c: true } })')).text)).toEqual({ a: [1, 2], b: { c: true } })
    expect((await js('document.querySelector("[data-testid=email]")')).text).toMatch(/^input#email/)
    expect((await js('await new Promise(r => setTimeout(() => r("done"), 50))')).text).toBe('"done"')
    expect((await js('window.__testbed.getState().url')).text).toContain('forms.html')
    const err = await js('throw new Error("boom")')
    expect(err.text).toMatch(/^\[script_error\] Error: boom/)
  })
})

test.describe('dialogs', () => {
  // Playwright auto-dismisses dialogs on its pages unless a listener exists;
  // a no-op listener leaves them for OpenChrome to handle.
  const keepDialogs = (page: import('@playwright/test').Page) => page.on('dialog', () => {})
  test('alerts are dismissed automatically and reported', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dialogs.html')
    keepDialogs(page)
    const r = await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'alert-btn') })
    expect(r.text).toMatch(/Note: An alert dialog appeared and was dismissed/)
  })

  test('confirm blocks other tools until handle_dialog answers it', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dialogs.html')
    keepDialogs(page)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'confirm-btn') })
    const blocked = await oc.mcp.call('read_page', { tabId })
    expect(blocked.text).toMatch(/^\[dialog_open\] A JavaScript confirm dialog is open/)
    const answered = await oc.mcp.ok('handle_dialog', { tabId, accept: true })
    expect(answered.text).toMatch(/^Accepted the confirm dialog/)
    expect((await testbedState(page)).custom.dialogs).toBeTruthy()
    await expect(page.locator('[data-testid="confirm-result"]')).toContainText('confirmed')
  })

  test('prompt receives text', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dialogs.html')
    keepDialogs(page)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'prompt-btn') })
    await oc.mcp.ok('handle_dialog', { tabId, accept: true, promptText: 'OpenChrome' })
    await expect(page.locator('[data-testid="prompt-result"]')).toContainText('OpenChrome')
  })

  test('navigate accepts a beforeunload prompt', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dialogs.html')
    keepDialogs(page)
    await page.locator('[data-testid="beforeunload-toggle"]').check()
    await page.locator('body').click({ position: { x: 5, y: 300 } })
    await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
    const r = await oc.mcp.ok('navigate', { tabId, url: 'http://localhost:8700/index.html' })
    expect(JSON.parse(r.text.split('\nNote:')[0]).url).toBe('http://localhost:8700/')
  })
})

test.describe('uploads and windows', () => {
  test('file_upload attaches local files that the server receives', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'upload.html')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-upload-'))
    const file = path.join(dir, 'resume.txt')
    fs.writeFileSync(file, 'OpenChrome upload test\n')
    const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    const ref = await refOf(oc, tabId, /button "Resume \(single file\)"/)
    const r = await oc.mcp.ok('file_upload', { tabId, ref, paths: [file] })
    expect(r.text).toContain('resume.txt')
    expect((await testbedState(page)).custom.upload.single[0].name).toBe('resume.txt')
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref: await refOf(oc, tabId, /button "Upload all files"/) })
    await expect.poll(async () => JSON.stringify((await testbedState(page)).custom.upload.response ?? '')).toContain(sha)
  })

  test('upload_image puts a screenshot into a file input and onto a drop zone', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'upload.html')
    const shot = await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
    const imageId = /imageId (img_\d+)/.exec(shot.text)![1]
    const ref = await refOf(oc, tabId, /button "Attachments/)
    await oc.mcp.ok('upload_image', { tabId, imageId, ref, filename: 'shot.jpg' })
    expect((await testbedState(page)).custom.upload.multiple[0]).toMatchObject({ name: 'shot.jpg', type: 'image/jpeg' })
    await oc.mcp.ok('upload_image', { tabId, imageId, coordinate: await centerOf(page, 'drop-zone') })
    expect((await testbedState(page)).custom.upload.dropped.length).toBe(1)
  })

  test('resize_window changes the window size', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const r = await oc.mcp.ok('resize_window', { tabId, width: 900, height: 700 })
    expect(r.text).toMatch(/^Resized window \d+ to 900x700/)
  })
})
