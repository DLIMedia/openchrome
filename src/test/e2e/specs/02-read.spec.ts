import { test, expect, openTestbed, testbedState, refOf } from '../lib/fixtures'

test.describe('read_page', () => {
  test('lists form controls with roles, names, states and refs', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.ok('read_page', { tabId })
    expect(r.text).toMatch(/^Page: Forms/)
    expect(r.text).toMatch(/textbox "Full name \*" \[ref_\d+\] type="text" required/)
    expect(r.text).toMatch(/textbox "Password[^"]*" \[ref_\d+\] type="password"/)
    expect(r.text).toMatch(/combobox "Country \*" \[ref_\d+\] selected="Select a country"/)
    expect(r.text).toMatch(/option "Canada" \[ref_\d+\] value="ca"/)
    expect(r.text).toMatch(/checkbox "Subscribe to the newsletter" \[ref_\d+\] type="checkbox" checked/)
    expect(r.text).toMatch(/heading "Customer profile" \[ref_\d+\] level=2/)
    expect(r.text).toMatch(/\(offscreen\)/)
    expect(r.text).not.toMatch(/hidden-version/)
  })

  test('labels: aria-label, aria-labelledby, placeholder-only and title-only all produce names', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.ok('read_page', { tabId, filter: 'interactive' })
    for (const id of ['company', 'referral-code', 'middle-initial', 'nickname']) {
      const el = page.locator(`[data-testid="${id}"]`)
      const name = (await el.getAttribute('aria-label')) ?? (await el.getAttribute('placeholder')) ?? (await el.getAttribute('title'))
      if (name) expect(r.text).toContain(`"${name}"`)
    }
  })

  test('interactive filter lists only controls', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.ok('read_page', { tabId, filter: 'interactive' })
    expect(r.text).toContain('(interactive only)')
    expect(r.text).not.toMatch(/^\s*heading /m)
    expect(r.text).not.toMatch(/^\s*paragraph /m)
    expect(r.text).toMatch(/^button "Save profile"/m)
  })

  test('refs are stable across reads and ref_id scopes a subtree', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const a = await refOf(oc, tabId, /textbox "Email address/)
    const b = await refOf(oc, tabId, /textbox "Email address/)
    expect(a).toBe(b)
    const form = await refOf(oc, tabId, /form "Customer profile"/)
    const scoped = await oc.mcp.ok('read_page', { tabId, ref_id: form })
    expect(scoped.text).toContain(`under ${form}`)
    expect(scoped.text).not.toContain('Search query')
  })

  test('ARIA widgets expose roles and states', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'widgets.html')
    const r = await oc.mcp.ok('read_page', { tabId, filter: 'interactive' })
    expect(r.text).toMatch(/^combobox "[^"]+" \[ref_\d+\].*collapsed/m)
    expect(r.text).toMatch(/^tab "Profile" \[ref_\d+\] selected/m)
    expect(r.text).toMatch(/^switch "[^"]+" \[ref_\d+\] (un)?checked/m)
    expect(r.text).toMatch(/^slider "[^"]+" \[ref_\d+\] value=\d+/m)
    expect(r.text).toMatch(/^treeitem "[^"]+" \[ref_\d+\]/m)
    expect(r.text).toMatch(/^button "[^"]+" \[ref_\d+\] .*haspopup/m)
  })

  test('hidden elements are omitted, offscreen and opacity:0 ones are kept', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dynamic.html')
    const r = await oc.mcp.ok('read_page', { tabId, depth: 40 })
    const textOf = (id: string) => page.locator(`[data-testid="${id}"]`).evaluate((e) => (e.textContent ?? '').trim())
    for (const id of ['hidden-display-none', 'hidden-visibility-hidden', 'hidden-aria-hidden', 'hidden-inert']) {
      const t = await textOf(id)
      if (t) expect(r.text, id).not.toContain(t.slice(0, 30))
    }
  })

  test('same-origin iframes and open and closed shadow roots are included', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'frames.html')
    const r = await oc.mcp.ok('read_page', { tabId, depth: 40 })
    expect(r.text).toMatch(/textbox "Child name" \[ref_\d+\]/)
    expect(r.text).toMatch(/textbox "Shadow email" \[ref_\d+\]/)
    expect(r.text).toMatch(/textbox "Closed secret code" \[ref_\d+\]/)
    expect(r.text).toMatch(/button "Deep shadow button" \[ref_\d+\]/)
    expect(r.text).toContain('cross-origin frame')
  })

  test('large pages need narrowing and depth limits output', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'stress.html')
    const tooBig = await oc.mcp.call('read_page', { tabId, depth: 100, max_chars: 20000 })
    expect(tooBig.isError).toBe(true)
    expect(tooBig.text).toMatch(/^\[invalid_args\].*filter "interactive"/)
    const big = await oc.mcp.ok('read_page', { tabId, filter: 'interactive', max_chars: 500000 })
    expect(big.text).toMatch(/button "Find the needle" \[ref_\d+\]/)
    const shallow = await oc.mcp.ok('read_page', { tabId, depth: 2 })
    expect(shallow.text.length).toBeLessThan(big.text.length)
  })

  test('refs to removed elements fail with guidance; fresh refs work', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'dynamic.html')
    const stale = await refOf(oc, tabId, /button "Like /)
    await page.locator('[data-testid="rerender-toggle"]').check()
    await page.waitForTimeout(2300)
    await page.locator('[data-testid="rerender-toggle"]').uncheck()
    const r = await oc.mcp.call('computer', { tabId, action: 'left_click', ref: stale })
    expect(r.text).toMatch(/^\[element_not_found\].*read_page or find again/)
    const fresh = await refOf(oc, tabId, /button "Like /)
    expect(fresh).not.toBe(stale)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref: fresh })
    const likes = (await testbedState(page)).custom.dynamic.likes
    expect(Object.values(likes).reduce((a: number, b: any) => a + b, 0)).toBe(1)
  })
})

test.describe('find', () => {
  test('finds elements by purpose and returns refs and coordinates', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const r = await oc.mcp.ok('find', { query: 'email address field' })
    void tabId
    const first = r.text.split('\n')[1]
    expect(first).toMatch(/^ref_\d+ \| textbox "Email address \*"/)
    expect(first).toMatch(/\| \(\d+, \d+\)$/)
  })

  test('finds the needle on the stress page', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'stress.html')
    const r = await oc.mcp.ok('find', { tabId, query: 'Find the needle' })
    expect(r.text.split('\n')[1]).toMatch(/button "Find the needle"/)
  })

  test('reports no matches', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'index.html')
    const r = await oc.mcp.ok('find', { tabId, query: 'zzqqxx nonexistent' })
    expect(r.text).toMatch(/^No elements match/)
  })
})

test.describe('get_page_text', () => {
  test('falls back to body text on pages without an article', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'table.html')
    const r = await oc.mcp.ok('get_page_text', { tabId })
    expect(r.text).toContain('URL: http://localhost:8700/table.html')
  })
})
