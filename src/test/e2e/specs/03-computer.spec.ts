import { test, expect, openTestbed, testbedState, testbedEvents, centerOf, refOf, launchOpenChrome, closeOpenChrome } from '../lib/fixtures'

const custom = (s: any) => s.custom.interactions

test.describe('computer: mouse', () => {
  test('left_click by coordinate produces a trusted click', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const [x, y] = await centerOf(page, 'click-counter')
    const r = await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: [x, y] })
    expect(r.text).toMatch(/^Clicked \(\d+, \d+\) on button/)
    expect(custom(await testbedState(page)).clicks).toBe(1)
    const clicks = await testbedEvents(page, 'click', 'click-counter')
    expect(clicks).toHaveLength(1)
    expect(clicks[0].isTrusted).toBe(true)
  })

  test('left_click by ref', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const ref = await refOf(oc, tabId, /button "Click me/)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref })
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref })
    expect(custom(await testbedState(page)).clicks).toBe(2)
  })

  test('double and triple click', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.mcp.ok('computer', { tabId, action: 'double_click', coordinate: await centerOf(page, 'dblclick-target') })
    expect(custom(await testbedState(page)).dblclicks).toBe(1)
    await oc.mcp.ok('computer', { tabId, action: 'triple_click', coordinate: await centerOf(page, 'triple-click-para') })
    const sel = custom(await testbedState(page)).tripleClickSelection
    expect(sel?.length).toBeGreaterThan(20)
  })

  test('right click opens the custom context menu and a menu item works', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.mcp.ok('computer', { tabId, action: 'right_click', coordinate: await centerOf(page, 'context-area') })
    expect(custom(await testbedState(page)).contextMenuOpen).toBe(true)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'context-rename') })
    expect(custom(await testbedState(page)).contextAction).toBe('rename')
  })

  test('modifier clicks report held keys and middle button', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const at = await centerOf(page, 'modifier-target')
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: at, modifiers: 'ctrl+shift' })
    await oc.mcp.ok('computer', { tabId, action: 'middle_click', coordinate: at })
    const clicks = custom(await testbedState(page)).modifierClicks
    expect(clicks[0]).toMatchObject({ button: 0, ctrlKey: true, shiftKey: true, altKey: false })
    expect(clicks[1]).toMatchObject({ button: 1 })
  })

  test('hover reveals a CSS :hover menu', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.mcp.ok('computer', { tabId, action: 'hover', coordinate: await centerOf(page, 'hover-menu-trigger') })
    await expect(page.locator('[data-testid="hover-item-phones"]')).toBeVisible()
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'hover-item-phones') })
    expect(custom(await testbedState(page)).hoverMenuChoice).toBe('phones')
  })

  test('clicking a covered button warns that the overlay gets the click', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const ref = await refOf(oc, tabId, /button "Covered button"/)
    const r = await oc.mcp.ok('computer', { tabId, action: 'left_click', ref })
    expect(r.text).toContain('Warning: the element was covered by')
    const obscured = custom(await testbedState(page)).obscured
    expect(obscured.overlay).toBe(1)
    expect(obscured.coveredBtn).toBe(0)
  })

  test('tiny and edge-of-viewport targets', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'tiny-btn') })
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'edge-btn') })
    const s = custom(await testbedState(page))
    expect(s.tinyClicks).toBe(1)
    expect(s.edgeClicks).toBe(1)
  })

  test('canvas click lands on the exact coordinate', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const canvas = page.locator('[data-testid="grid-canvas"]')
    await canvas.scrollIntoViewIfNeeded()
    const b = (await canvas.boundingBox())!
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: [Math.round(b.x) + 150, Math.round(b.y) + 100] })
    const [p] = custom(await testbedState(page)).gridClicks
    expect(Math.abs(p.x - 150)).toBeLessThanOrEqual(1.5)
    expect(Math.abs(p.y - 100)).toBeLessThanOrEqual(1.5)
  })

  test('left_click_drag draws on the canvas and reorders the pointer-sortable list', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const pad = page.locator('[data-testid="drawing-pad"]')
    await pad.scrollIntoViewIfNeeded()
    const b = (await pad.boundingBox())!
    await oc.mcp.ok('computer', {
      tabId,
      action: 'left_click_drag',
      start_coordinate: [Math.round(b.x + 40), Math.round(b.y + 40)],
      coordinate: [Math.round(b.x + 240), Math.round(b.y + 140)],
    })
    expect(custom(await testbedState(page)).drawing.strokes).toBe(1)

    const from = await centerOf(page, 'sortable-item-alpha')
    const to = await centerOf(page, 'sortable-item-delta')
    await oc.mcp.ok('computer', { tabId, action: 'left_click_drag', start_coordinate: from, coordinate: [to[0], to[1] + 8] })
    const order = custom(await testbedState(page)).sortableOrder
    expect(order[0]).not.toBe('alpha')
  })

  test('left_click_drag performs HTML5 drag and drop', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    const from = await centerOf(page, 'card-a')
    const to = await centerOf(page, 'zone-done')
    await oc.mcp.ok('computer', { tabId, action: 'left_click_drag', start_coordinate: from, coordinate: to })
    expect(custom(await testbedState(page)).dnd['card-a']).toBe('done')
  })
})

test.describe('computer: keyboard', () => {
  test('type sends trusted key events and fills a field', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const ref = await refOf(oc, tabId, /textbox "Full name/)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref })
    await oc.mcp.ok('computer', { tabId, action: 'type', text: 'Ada Lovelace!' })
    expect(await page.locator('[data-testid="full-name"]').inputValue()).toBe('Ada Lovelace!')
    const downs = await testbedEvents(page, 'keydown', 'full-name')
    expect(downs.length).toBeGreaterThanOrEqual(12)
    expect(downs.every((e: any) => e.isTrusted)).toBe(true)
    expect(downs.find((e: any) => e.key === 'A')?.shiftKey).toBe(true)
  })

  test('type handles unicode and newlines in a textarea', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const ref = await refOf(oc, tabId, /textbox "Short bio"/)
    await oc.mcp.ok('computer', { tabId, action: 'type', ref, text: 'Line one\nCafé ☕ — ünïcödé' })
    expect(await page.locator('[data-testid="bio"]').inputValue()).toBe('Line one\nCafé ☕ — ünïcödé')
  })

  test('key presses chords, named keys and repeats', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'interactions.html')
    await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: await centerOf(page, 'keypad') })
    await oc.mcp.ok('computer', { tabId, action: 'key', text: 'ctrl+shift+k Escape ArrowDown F5 alt+=' })
    await oc.mcp.ok('computer', { tabId, action: 'key', text: 'a', repeat: 3 })
    const combos = custom(await testbedState(page)).keys.map((k: any) => k.combo).filter((c: string) => !/^(Ctrl|Shift|Alt|Meta)(\+(Ctrl|Shift|Alt|Meta))*$/.test(c))
    expect(combos).toEqual(['Ctrl+Shift+K', 'Escape', 'ArrowDown', 'F5', 'Alt+=', 'A', 'A', 'A'])
    // Shift+Tab is real keyboard navigation: focus leaves the pad.
    await oc.mcp.ok('computer', { tabId, action: 'key', text: 'shift+Tab' })
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).not.toBe('keypad')
  })

  test('ctrl+a then Backspace clears a field', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const ref = await refOf(oc, tabId, /textbox "Full name/)
    await oc.mcp.ok('computer', { tabId, action: 'type', ref, text: 'to be removed' })
    await oc.mcp.ok('computer', { tabId, action: 'key', text: 'ctrl+a Backspace' })
    expect(await page.locator('[data-testid="full-name"]').inputValue()).toBe('')
  })

  test('Enter submits a form and the navigation is reported', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const q = await refOf(oc, tabId, /textbox "Search query"/)
    await oc.mcp.ok('computer', { tabId, action: 'type', ref: q, text: 'hello world' })
    const r = await oc.mcp.ok('computer', { tabId, action: 'key', text: 'Enter' })
    expect(r.text).toMatch(/navigated to http:\/\/localhost:8700\/api\/echo\?q=hello\+world/)
    await expect(page).toHaveURL(/\/api\/echo\?q=hello\+world/)
  })

  test('unknown keys are rejected clearly', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'interactions.html')
    const r = await oc.mcp.call('computer', { tabId, action: 'key', text: 'hyper+q' })
    expect(r.isError).toBe(true)
    expect(r.text).toMatch(/^\[invalid_args\].*hyper/)
  })
})

test.describe('computer: screenshots and scrolling', () => {
  test('screenshot returns a JPEG of the viewport', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const r = await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
    expect(r.images).toHaveLength(1)
    expect(r.images[0].mimeType).toBe('image/jpeg')
    const bytes = Buffer.from(r.images[0].data, 'base64')
    expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8')
    expect(r.text).toMatch(/1280x800; imageId img_\d+/)
  })

  test('screenshot activates a background tab', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
    expect(r.images).toHaveLength(1)
    const tab = await oc.sw.evaluate((id) => chrome.tabs.get(id), tabId)
    expect(tab.active).toBe(true)
  })

  test('scroll moves the page and returns a screenshot', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'scrolling.html')
    const r = await oc.mcp.ok('computer', { tabId, action: 'scroll', coordinate: [10, 400], scroll_direction: 'down', scroll_amount: 5 })
    expect(r.images).toHaveLength(1)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
    await oc.mcp.ok('computer', { tabId, action: 'scroll', coordinate: [10, 400], scroll_direction: 'up', scroll_amount: 20 })
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('scroll at a coordinate scrolls an inner container', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'scrolling.html')
    const at = await centerOf(page, 'nested-scroll')
    const before = await page.evaluate(() => window.scrollY)
    const r = await oc.mcp.ok('computer', { tabId, action: 'scroll', coordinate: at, scroll_direction: 'down', scroll_amount: 3 })
    expect(await page.locator('[data-testid="nested-scroll"]').evaluate((e) => e.scrollTop)).toBeGreaterThan(100)
    expect(await page.evaluate(() => window.scrollY)).toBe(before)
    expect(r.text).toContain('inner scroll area')
  })

  test('scroll_to brings an offscreen element into view', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'scrolling.html')
    const ref = await refOf(oc, tabId, /button "Bottom target/)
    const r = await oc.mcp.ok('computer', { tabId, action: 'scroll_to', ref })
    expect(r.text).toMatch(/into view; its center is now at \(\d+, \d+\)/)
    await expect(page.locator('text=Bottom target').first()).toBeInViewport()
  })

  test('zoom returns a close-up of a region', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const r = await oc.mcp.ok('computer', { tabId, action: 'zoom', region: [0, 0, 400, 200] })
    expect(r.images).toHaveLength(1)
    expect(r.text).toMatch(/at 400x200/)
  })

  test('wait pauses', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const t = Date.now()
    await oc.mcp.ok('computer', { tabId, action: 'wait', duration: 1 })
    expect(Date.now() - t).toBeGreaterThanOrEqual(950)
  })

  test('coordinates outside the screenshot are rejected', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const r = await oc.mcp.call('computer', { tabId, action: 'left_click', coordinate: [5000, 10] })
    expect(r.text).toMatch(/^\[invalid_args\] Coordinate/)
  })
})

test.describe('computer: screenshot scaling', () => {
  test('large viewport and high DPI map screenshot coordinates back to the page', async () => {
    const oc = await launchOpenChrome({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 2 })
    try {
      const { page, tabId } = await openTestbed(oc, 'interactions.html')
      const shot = await oc.mcp.ok('computer', { tabId, action: 'screenshot' })
      const m = /\((\d+)x(\d+), scaled from a 1920x1200 viewport/.exec(shot.text)
      expect(m).not.toBeNull()
      const factor = 1920 / Number(m![1])
      expect(factor).toBeGreaterThan(1.3)
      const canvas = page.locator('[data-testid="grid-canvas"]')
      await canvas.scrollIntoViewIfNeeded()
      const b = (await canvas.boundingBox())!
      const cssX = b.x + 200
      const cssY = b.y + 150
      await oc.mcp.ok('computer', { tabId, action: 'left_click', coordinate: [Math.round(cssX / factor), Math.round(cssY / factor)] })
      const [p] = (await testbedState(page)).custom.interactions.gridClicks
      expect(Math.abs(p.x - 200)).toBeLessThanOrEqual(factor + 0.5)
      expect(Math.abs(p.y - 150)).toBeLessThanOrEqual(factor + 0.5)
    } finally {
      await closeOpenChrome(oc)
    }
  })
})
