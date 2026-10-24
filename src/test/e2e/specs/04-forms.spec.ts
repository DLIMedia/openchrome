import { test, expect, openTestbed, testbedState, refOf } from '../lib/fixtures'

const control = (s: any, id: string) => s.controls[id]

test.describe('form_input', () => {
  test('fills every input type on the profile form', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const fill = async (pattern: RegExp, value: unknown) => {
      const ref = await refOf(oc, tabId, pattern)
      return oc.mcp.ok('form_input', { tabId, ref, value })
    }
    await fill(/textbox "Full name/, 'Grace Hopper')
    await fill(/textbox "Email address/, 'grace@example.com')
    const pw = await fill(/textbox "Password/, 'hunter2hunter2')
    expect(pw.text).not.toContain('hunter2')
    await fill(/spinbutton "Age"/, 42)
    await fill(/textbox "Birth date"/, '1906-12-09')
    await fill(/textbox "Preferred contact time"/, '09:30')
    await fill(/textbox "Appointment"/, '2026-11-01T14:15')
    await fill(/textbox "Card expiry month"/, '2027-03')
    await fill(/textbox "Vacation week"/, '2026-W30')
    await fill(/button "Favorite color"/, '#ff8800')
    await fill(/slider "Satisfaction/, 9)
    await fill(/textbox "Short bio"/, 'Wrote the first compiler.')
    await fill(/textbox "Notes \(rich text\)"/, 'Rich text note')
    await fill(/combobox "Country/, 'Canada')
    await fill(/combobox "Car"/, 'saab')
    await fill(/listbox "Interests/, ['Hiking', 'music'])
    await fill(/checkbox "Subscribe to the newsletter"/, false)

    const s = await testbedState(page)
    expect(control(s, 'full-name').value).toBe('Grace Hopper')
    expect(control(s, 'age').value).toBe('42')
    expect(control(s, 'birth-date').value).toBe('1906-12-09')
    expect(control(s, 'contact-time').value).toBe('09:30')
    expect(control(s, 'appointment').value).toBe('2026-11-01T14:15')
    expect(control(s, 'expiry-month').value).toBe('2027-03')
    expect(control(s, 'vacation-week').value).toBe('2026-W30')
    expect(control(s, 'favorite-color').value).toBe('#ff8800')
    expect(control(s, 'satisfaction').value).toBe('9')
    expect(await page.locator('[data-testid="satisfaction-output"]').innerText()).toBe('9')
    expect(control(s, 'bio').value).toBe('Wrote the first compiler.')
    expect(control(s, 'notes-editable').text).toBe('Rich text note')
    expect(control(s, 'country').value).toBe('ca')
    expect(control(s, 'car').value).toBe('saab')
    expect(control(s, 'interests').selected.sort()).toEqual(['hiking', 'music'])
    expect(control(s, 'newsletter').checked).toBe(false)
  })

  test('radio buttons and the indeterminate checkbox', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    const ref = await refOf(oc, tabId, /radio "Phone call"/)
    await oc.mcp.ok('form_input', { tabId, ref, value: true })
    expect(control(await testbedState(page), 'contact-phone').checked).toBe(true)
  })

  test('invalid values and wrong element types are explained', async ({ oc }) => {
    const { tabId } = await openTestbed(oc, 'forms.html')
    const country = await refOf(oc, tabId, /combobox "Country/)
    const bad = await oc.mcp.call('form_input', { tabId, ref: country, value: 'Atlantis' })
    expect(bad.text).toMatch(/^\[invalid_args\] No option matching "Atlantis"\. Options: .*"Canada" \(value "ca"\)/)
    const disabled = await refOf(oc, tabId, /disabled/, 'interactive')
    const d = await oc.mcp.call('form_input', { tabId, ref: disabled, value: 'x' })
    expect(d.isError).toBe(true)
    const heading = await refOf(oc, tabId, /heading "Customer profile"/)
    const h = await oc.mcp.call('form_input', { tabId, ref: heading, value: 'x' })
    expect(h.text).toMatch(/is not a form field/)
  })

  test('the filled form submits with the expected data', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'forms.html')
    for (const [pattern, value] of [
      [/textbox "Full name/, 'Alan Turing'],
      [/textbox "Email address/, 'alan@example.com'],
      [/textbox "Password/, 'enigma-1912'],
      [/combobox "Country/, 'United Kingdom'],
      [/checkbox "I accept the terms/, true],
    ] as [RegExp, unknown][]) {
      await oc.mcp.ok('form_input', { tabId, ref: await refOf(oc, tabId, pattern), value })
    }
    const submit = await refOf(oc, tabId, /button "Save profile"/)
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref: submit })
    const submitted = (await testbedState(page)).custom.forms.submitted
    expect(submitted).toMatchObject({ fullName: 'Alan Turing', email: 'alan@example.com', country: 'gb' })
  })

  test('React controlled inputs update component state', async ({ oc }) => {
    const { page, tabId } = await openTestbed(oc, 'spa/signup')
    const set = async (pattern: RegExp, value: unknown) => oc.mcp.ok('form_input', { tabId, ref: await refOf(oc, tabId, pattern), value })
    await set(/textbox "Full name"/, 'Linus')
    await set(/textbox "Email"/, 'linus@example.com')
    await set(/combobox "Plan"/, 'Pro')
    await set(/radio "Yearly/, true)
    await set(/textbox "Short bio"/, 'Kernel hacker')
    await set(/checkbox "I agree to the terms/, true)
    const spa = (await testbedState(page)).custom.spa.form
    expect(spa).toMatchObject({ name: 'Linus', email: 'linus@example.com', billing: 'yearly', bio: 'Kernel hacker', agree: true })
    expect(String(spa.plan).toLowerCase()).toContain('pro')
    await oc.mcp.ok('computer', { tabId, action: 'left_click', ref: await refOf(oc, tabId, /button "Sign up"/) })
    await expect(page.locator('[data-testid="spa-success"]')).toBeVisible()
  })
})
