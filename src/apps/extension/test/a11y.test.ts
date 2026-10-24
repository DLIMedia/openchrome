import { beforeEach, describe, expect, it } from 'vitest'
import { accessibleName, generateTree, implicitRole, roleOf } from '../src/content/a11y'
import { resetRefsForTest, resolveRef } from '../src/content/refs'
import { findElements } from '../src/content/find'
import { setFormValue } from '../src/content/forms'

function tree(html: string, filter: 'all' | 'interactive' = 'all') {
  document.body.innerHTML = html
  return generateTree({ filter, depth: 30, maxChars: 100000 })
}

beforeEach(() => resetRefsForTest())

describe('roles and names', () => {
  it('maps implicit roles', () => {
    document.body.innerHTML = `<a href="/x">x</a><a>no href</a><input type="checkbox"><input type="range"><select><option>a</option></select><select multiple></select><h2>t</h2><nav></nav>`
    const [a, a2, cb, range, sel, multi, h2, nav] = Array.from(document.body.children)
    expect(implicitRole(a)).toBe('link')
    expect(implicitRole(a2)).toBe('')
    expect(implicitRole(cb)).toBe('checkbox')
    expect(implicitRole(range)).toBe('slider')
    expect(implicitRole(sel)).toBe('combobox')
    expect(implicitRole(multi)).toBe('listbox')
    expect(implicitRole(h2)).toBe('heading')
    expect(implicitRole(nav)).toBe('navigation')
  })

  it('prefers explicit roles and treats presentation as none', () => {
    document.body.innerHTML = `<div role="button">Go</div><table role="presentation"></table>`
    expect(roleOf(document.body.children[0])).toBe('button')
    expect(roleOf(document.body.children[1])).toBe('')
  })

  it('computes accessible names in priority order', () => {
    document.body.innerHTML = `
      <span id="l1">Billing</span><span id="l2">address</span>
      <input id="a" aria-labelledby="l1 l2" aria-label="ignored">
      <input id="b" aria-label="Search the site">
      <label for="c">Full name</label><input id="c" placeholder="ignored">
      <label>Wrapped <input id="d"></label>
      <input id="e" placeholder="Only placeholder">
      <input id="f" title="Only title">
      <button id="g"><span>Save</span> changes</button>
      <input id="h" type="submit">
      <img id="i" alt="Company logo">`
    const name = (id: string) => accessibleName(document.getElementById(id)!)
    expect(name('a')).toBe('Billing address')
    expect(name('b')).toBe('Search the site')
    expect(name('c')).toBe('Full name')
    expect(name('d')).toBe('Wrapped')
    expect(name('e')).toBe('Only placeholder')
    expect(name('f')).toBe('Only title')
    expect(name('g')).toBe('Save changes')
    expect(name('h')).toBe('Submit')
    expect(name('i')).toBe('Company logo')
  })
})

describe('generateTree', () => {
  it('renders roles, names, refs and states, without redundant labels', () => {
    const t = tree(`
      <main>
        <h1>Checkout</h1>
        <form aria-label="Payment">
          <label for="n">Name</label><input id="n" value="Ada" required>
          <label><input type="checkbox" checked> Save card</label>
          <select aria-label="Country"><option value="us">United States</option><option value="ca" selected>Canada</option></select>
          <button disabled>Pay</button>
        </form>
      </main>`)
    expect(t.text).toBe(
      [
        'main [ref_1]',
        '  heading "Checkout" [ref_2] level=1',
        '  form "Payment" [ref_3]',
        '    textbox "Name" [ref_4] type="text" value="Ada" required',
        '    checkbox "Save card" [ref_5] type="checkbox" checked',
        '    combobox "Country" [ref_6] selected="Canada"',
        '      option "United States" [ref_7] value="us"',
        '      option "Canada" [ref_8] selected value="ca"',
        '    button "Pay" [ref_9] disabled',
      ].join('\n'),
    )
  })

  it('masks passwords', () => {
    const t = tree(`<input type="password" aria-label="Password" value="secret123">`)
    expect(t.text).toContain('value="•••••••••"')
    expect(t.text).not.toContain('secret123')
  })

  it('skips hidden subtrees', () => {
    const t = tree(`<div hidden><button>A</button></div><div aria-hidden="true"><button>B</button></div><div style="display:none"><button>C</button></div><button>D</button>`)
    expect(t.text).toBe('button "D" [ref_1]')
  })

  it('interactive filter flattens output', () => {
    const t = tree(`<nav><ul><li><a href="/a">Home</a></li></ul></nav><p>Text</p><button>Go</button>`, 'interactive')
    expect(t.text).toBe('link "Home" [ref_1] href="/a"\nbutton "Go" [ref_2]')
  })

  it('keeps refs stable and scopes by ref_id', () => {
    document.body.innerHTML = `<section aria-label="One"><button>A</button></section><section aria-label="Two"><button>B</button></section>`
    const first = generateTree({ filter: 'all', depth: 10, maxChars: 10000 })
    const second = generateTree({ filter: 'all', depth: 10, maxChars: 10000 })
    expect(second.text).toBe(first.text)
    const two = first.nodes.find((n) => n.name === 'Two')!
    const scoped = generateTree({ filter: 'all', depth: 10, maxChars: 10000, refId: two.ref })
    expect(scoped.text).toContain('button "B"')
    expect(scoped.text).not.toContain('button "A"')
  })

  it('reports overflow', () => {
    const t = tree(Array.from({ length: 200 }, (_, i) => `<button>Button ${i}</button>`).join(''))
    expect(generateTree({ filter: 'all', depth: 10, maxChars: 500 }).overflow).toBe(true)
    expect(t.overflow).toBe(false)
  })

  it('describes open shadow roots and slotted content', () => {
    document.body.innerHTML = `<x-card><button slot="action">Slotted</button></x-card>`
    const host = document.querySelector('x-card')!
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<label for="e">Shadow email</label><input id="e"><slot name="action"></slot>`
    const t = generateTree({ filter: 'interactive', depth: 10, maxChars: 10000 })
    expect(t.text).toContain('textbox "Shadow email"')
    expect(t.text).toContain('button "Slotted"')
  })

  it('throws a helpful error for stale refs', () => {
    tree(`<button>Gone</button>`)
    document.body.innerHTML = ''
    expect(() => resolveRef('ref_1')).toThrow(/no longer exists/)
  })
})

describe('find', () => {
  it('ranks name matches first', () => {
    document.body.innerHTML = `<label for="q">Search products</label><input id="q"><button>Search</button><a href="/help">Help with search</a>`
    const r = findElements('search button')
    expect(r.matches[0].role).toBe('button')
    expect(r.matches.map((m) => m.name)).toContain('Search products')
  })
})

describe('form_input', () => {
  it('sets text, selects and checkboxes and fires events', () => {
    document.body.innerHTML = `<input id="t" aria-label="T"><select id="s" aria-label="S"><option value="a">Alpha</option><option value="b">Beta</option></select><input id="c" type="checkbox" aria-label="C">`
    const events: string[] = []
    document.body.addEventListener('input', (e) => events.push(`input:${(e.target as HTMLElement).id}`))
    document.body.addEventListener('change', (e) => events.push(`change:${(e.target as HTMLElement).id}`))
    const t = generateTree({ filter: 'interactive', depth: 5, maxChars: 10000 })
    const ref = (name: string) => t.nodes.find((n) => n.name === name)!.ref
    expect(setFormValue(ref('T'), 'hello')).toBe('Set textbox "T" to "hello"')
    expect(setFormValue(ref('S'), 'Beta')).toBe('Set combobox "S" to "Beta"')
    expect(setFormValue(ref('C'), true)).toBe('Checked checkbox "C"')
    expect((document.getElementById('t') as HTMLInputElement).value).toBe('hello')
    expect((document.getElementById('s') as HTMLSelectElement).value).toBe('b')
    expect((document.getElementById('c') as HTMLInputElement).checked).toBe(true)
    expect(events).toEqual(expect.arrayContaining(['input:t', 'change:t', 'input:s', 'change:s', 'change:c']))
  })

  it('lists options when no option matches', () => {
    document.body.innerHTML = `<select aria-label="S"><option value="a">Alpha</option></select>`
    const t = generateTree({ filter: 'interactive', depth: 5, maxChars: 10000 })
    expect(() => setFormValue(t.nodes[0].ref, 'Zeta')).toThrow(/No option matching "Zeta"\. Options: "Alpha" \(value "a"\)/)
  })
})
