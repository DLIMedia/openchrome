import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, FormEvent, MouseEvent, ReactNode, SetStateAction } from 'react'

const BASE = '/spa'

type Route = 'home' | 'signup' | 'settings'

const ROUTES: Record<Route, { path: string; label: string }> = {
  home: { path: `${BASE}/`, label: 'Home' },
  signup: { path: `${BASE}/signup`, label: 'Sign up' },
  settings: { path: `${BASE}/settings`, label: 'Settings' },
}

function routeFromPath(pathname: string): Route {
  const rest = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname
  const seg = rest.replace(/^\/+|\/+$/g, '')
  if (seg === 'signup') return 'signup'
  if (seg === 'settings') return 'settings'
  return 'home'
}

export interface SignupForm {
  name: string
  email: string
  password: string
  plan: string
  agree: boolean
  billing: 'monthly' | 'yearly'
  bio: string
  seats: number
}

const EMPTY_FORM: SignupForm = {
  name: '',
  email: '',
  password: '',
  plan: 'free',
  agree: false,
  billing: 'monthly',
  bio: '',
  seats: 1,
}

const TOGGLES = [
  { key: 'email', label: 'Email notifications' },
  { key: 'push', label: 'Push notifications' },
  { key: 'digest', label: 'Weekly digest' },
  { key: 'beta', label: 'Beta features' },
] as const

type ToggleKey = (typeof TOGGLES)[number]['key']

const SEARCH_ITEMS = [
  'Account security', 'API tokens', 'Appearance', 'Billing history', 'Blocked users', 'Connected apps',
  'Data export', 'Email addresses', 'Keyboard shortcuts', 'Language and region', 'Notifications',
  'Password', 'Payment methods', 'Privacy', 'Profile photo', 'Sessions', 'Storage', 'Team members',
  'Two-factor authentication', 'Webhooks',
]

const DEBOUNCE_MS = 300

function maskPassword(form: SignupForm) {
  return { ...form, password: '*'.repeat(form.password.length) }
}

export function App() {
  const [route, setRoute] = useState<Route>(() => routeFromPath(location.pathname))
  const [navigations, setNavigations] = useState(0)
  const [form, setForm] = useState<SignupForm>(EMPTY_FORM)
  const [submitted, setSubmitted] = useState<SignupForm | null>(null)
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({ email: true, push: false, digest: true, beta: false })
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath(location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    document.title = `${ROUTES[route].label} — React SPA — OpenChrome Testbed`
  }, [route])

  const results = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase()
    return q ? SEARCH_ITEMS.filter((s) => s.toLowerCase().includes(q)) : SEARCH_ITEMS
  }, [debouncedQuery])

  const navigate = (to: Route) => {
    if (to === route) return
    history.pushState({ route: to }, '', ROUTES[to].path)
    setRoute(to)
    setNavigations((n) => n + 1)
  }

  // window.__testbed reads the latest React state through this ref.
  const snapshot = { route, path: location.pathname, navigations, form, submitted, settings: { toggles, query, debouncedQuery, results } }
  const stateRef = useRef(snapshot)
  stateRef.current = snapshot
  useEffect(() => {
    window.__testbed?.registerState('spa', () => stateRef.current)
  }, [])

  return (
    <>
      <header className="tb-topbar">
        <a className="tb-brand" href="/" data-testid="nav-home">← OpenChrome Testbed</a>
        <span>React SPA</span>
      </header>
      <main>
        <h1>React SPA</h1>
        <p className="lead">
          A React 18 single-page app with client-side routing and fully controlled inputs. Setting an
          input's DOM value directly does not update React state; the preview only changes when React's
          change handlers run.
        </p>
        <nav className="spa-nav" aria-label="App">
          {(Object.keys(ROUTES) as Route[]).map((r) => (
            <NavLink key={r} to={r} current={route} onNavigate={navigate} />
          ))}
        </nav>
        {route === 'home' && <Home onNavigate={navigate} />}
        {route === 'signup' && (
          <Signup form={form} setForm={setForm} submitted={submitted} setSubmitted={setSubmitted} />
        )}
        {route === 'settings' && (
          <Settings
            toggles={toggles}
            setToggles={setToggles}
            query={query}
            setQuery={setQuery}
            debouncedQuery={debouncedQuery}
            results={results}
          />
        )}
      </main>
    </>
  )
}

function NavLink({ to, current, onNavigate }: { to: Route; current: Route; onNavigate: (r: Route) => void }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onNavigate(to)
  }
  return (
    <a
      href={ROUTES[to].path}
      onClick={onClick}
      aria-current={current === to ? 'page' : undefined}
      data-testid={`spa-nav-${to}`}
    >
      {ROUTES[to].label}
    </a>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = `h-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}

function Home({ onNavigate }: { onNavigate: (r: Route) => void }) {
  return (
    <Card title="Welcome">
      <p data-testid="spa-home-text">
        This is the home route. Use the navigation above, or jump straight to the signup form.
      </p>
      <div className="row">
        <button type="button" onClick={() => onNavigate('signup')} data-testid="spa-start-signup">
          Start signup
        </button>
        <button type="button" className="secondary" onClick={() => onNavigate('settings')} data-testid="spa-open-settings">
          Open settings
        </button>
      </div>
    </Card>
  )
}

function Signup({
  form,
  setForm,
  submitted,
  setSubmitted,
}: {
  form: SignupForm
  setForm: Dispatch<SetStateAction<SignupForm>>
  submitted: SignupForm | null
  setSubmitted: (f: SignupForm | null) => void
}) {
  const set = <K extends keyof SignupForm>(key: K, value: SignupForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted({ ...form })
    window.__testbed?.log({ type: 'spa-submitted', target: 'spa-signup-form' })
  }

  return (
    <div className="spa-columns">
      <Card title="Create your account">
        <form className="spa-form" onSubmit={onSubmit} data-testid="spa-signup-form">
          <div className="field">
            <label htmlFor="spa-name">Full name</label>
            <input id="spa-name" value={form.name} onChange={(e) => set('name', e.target.value)} required autoComplete="name" data-testid="spa-name" />
          </div>
          <div className="field">
            <label htmlFor="spa-email">Email</label>
            <input id="spa-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required autoComplete="email" data-testid="spa-email" />
          </div>
          <div className="field">
            <label htmlFor="spa-password">Password</label>
            <input id="spa-password" type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" data-testid="spa-password" />
          </div>
          <div className="field">
            <label htmlFor="spa-plan">Plan</label>
            <select id="spa-plan" value={form.plan} onChange={(e) => set('plan', e.target.value)} data-testid="spa-plan">
              <option value="free">Free</option>
              <option value="pro">Pro ($9/month)</option>
              <option value="team">Team ($29/month)</option>
              <option value="enterprise">Enterprise (contact us)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="spa-seats">Number of seats</label>
            <input
              id="spa-seats"
              type="number"
              min={1}
              max={500}
              value={Number.isNaN(form.seats) ? '' : form.seats}
              onChange={(e) => set('seats', e.target.value === '' ? Number.NaN : Number(e.target.value))}
              data-testid="spa-seats"
            />
          </div>
          <fieldset className="field">
            <legend>Billing period</legend>
            <label>
              <input type="radio" name="billing" value="monthly" checked={form.billing === 'monthly'} onChange={() => set('billing', 'monthly')} data-testid="spa-billing-monthly" /> Monthly
            </label>{' '}
            <label>
              <input type="radio" name="billing" value="yearly" checked={form.billing === 'yearly'} onChange={() => set('billing', 'yearly')} data-testid="spa-billing-yearly" /> Yearly (2 months free)
            </label>
          </fieldset>
          <div className="field">
            <label htmlFor="spa-bio">Short bio</label>
            <textarea id="spa-bio" value={form.bio} onChange={(e) => set('bio', e.target.value)} rows={3} data-testid="spa-bio" />
          </div>
          <div className="field">
            <label>
              <input type="checkbox" checked={form.agree} onChange={(e) => set('agree', e.target.checked)} required data-testid="spa-agree" /> I agree to the terms of service
            </label>
          </div>
          <div className="row">
            <button type="submit" data-testid="spa-submit">Sign up</button>
            <button type="button" className="secondary" onClick={() => { setForm(EMPTY_FORM); setSubmitted(null) }} data-testid="spa-reset">
              Reset
            </button>
          </div>
        </form>
      </Card>
      <div>
        <Card title="Preview">
          <p className="hint">Live React state (password masked).</p>
          <pre data-testid="spa-state">{JSON.stringify(maskPassword(form), null, 2)}</pre>
        </Card>
        {submitted && (
          <div className="spa-success" role="status" data-testid="spa-success">
            <h2>Signed up!</h2>
            <pre data-testid="spa-submitted">{JSON.stringify(maskPassword(submitted), null, 2)}</pre>
          </div>
        )}
      </div>
    </div>
  )
}

function Settings({
  toggles,
  setToggles,
  query,
  setQuery,
  debouncedQuery,
  results,
}: {
  toggles: Record<ToggleKey, boolean>
  setToggles: Dispatch<SetStateAction<Record<ToggleKey, boolean>>>
  query: string
  setQuery: (q: string) => void
  debouncedQuery: string
  results: string[]
}) {
  return (
    <div className="spa-columns">
      <Card title="Preferences">
        <ul className="spa-toggle-list">
          {TOGGLES.map((t) => (
            <li key={t.key}>
              <span id={`spa-toggle-label-${t.key}`}>{t.label}</span>
              <button
                type="button"
                role="switch"
                aria-checked={toggles[t.key]}
                aria-labelledby={`spa-toggle-label-${t.key}`}
                className={toggles[t.key] ? '' : 'secondary'}
                onClick={() => setToggles((s) => ({ ...s, [t.key]: !s[t.key] }))}
                data-testid={`spa-toggle-${t.key}`}
              >
                {toggles[t.key] ? 'On' : 'Off'}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Find a setting">
        <label htmlFor="spa-search">Search settings</label>
        <input
          id="spa-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type to filter…"
          style={{ width: '100%', marginTop: 4 }}
          data-testid="spa-search"
        />
        <p className="hint" role="status" data-testid="spa-search-status">
          {query !== debouncedQuery ? 'Searching…' : `${results.length} result${results.length === 1 ? '' : 's'}`}
        </p>
        <ul className="spa-results" data-testid="spa-results">
          {results.map((r) => (
            <li key={r} data-testid={`spa-result-${r.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>{r}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
