import { useCallback, useEffect, useState } from 'react'
import type { AuditEntry, Grant, PermissionMode, Settings } from '../permissions/types'

const MODES: { id: PermissionMode; label: string; help: string }[] = [
  { id: 'ask', label: 'Ask before acting', help: 'Ask the first time the agent reads or acts on each site. You can allow once or always.' },
  { id: 'follow_a_plan', label: 'Follow a plan', help: 'The agent must present a plan listing the sites it will use. Approving the plan allows those sites for the session.' },
  {
    id: 'skip_all_permission_checks',
    label: 'Skip all permission checks',
    help: 'Never ask. Only use this for testing on sites you trust: the agent can act on any site, including signed-in accounts.',
  },
]

const send = <T,>(msg: object) => chrome.runtime.sendMessage(msg) as Promise<T>

function lines(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((l) => l.trim())
    .filter(Boolean)
}

export function PermissionsPage() {
  const [settings, setSettings] = useState<Settings>()
  const [grants, setGrants] = useState<Grant[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [blocked, setBlocked] = useState('')
  const [force, setForce] = useState('')

  const load = useCallback(async () => {
    const s = await send<Settings>({ type: 'get_settings' })
    setSettings(s)
    setBlocked(s.blockedDomains.join('\n'))
    setForce(s.forcePromptDomains.join('\n'))
    setGrants(await send<Grant[]>({ type: 'get_grants' }))
    setAudit(await send<AuditEntry[]>({ type: 'get_audit' }))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const update = async (patch: Partial<Settings>) => {
    setSettings((cur) => (cur ? { ...cur, ...patch } : cur))
    setSettings(await send<Settings>({ type: 'update_settings', patch }))
  }

  if (!settings) return <p className="muted">Loading…</p>

  return (
    <>
      <section className="card">
        <h2>Permission mode</h2>
        {MODES.map((m) => (
          <label key={m.id} style={{ display: 'block', marginBottom: 8 }}>
            <input type="radio" name="mode" checked={settings.permissionMode === m.id} onChange={() => void update({ permissionMode: m.id })} /> <strong>{m.label}</strong>
            <div className="muted" style={{ marginLeft: 22 }}>
              {m.help}
            </div>
          </label>
        ))}
        {settings.permissionMode === 'skip_all_permission_checks' && <p className="banner">Permission checks are off. The agent can act on any site without asking.</p>}
        <label className="muted">
          Deny a request if it is not answered within{' '}
          <input
            type="text"
            inputMode="numeric"
            style={{ width: 56 }}
            value={settings.promptTimeoutSec}
            onChange={(e) => void update({ promptTimeoutSec: Math.max(10, Number(e.target.value) || 120) })}
          />{' '}
          seconds
        </label>
      </section>

      <section className="card">
        <h2>Allowed sites</h2>
        {grants.length === 0 ? (
          <p className="muted">No sites are always allowed.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Site</th>
                <th>Allowed</th>
                <th>Since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {grants.map((g) => (
                <tr key={`${g.domain}-${g.type}`}>
                  <td>
                    <code>{g.domain}</code>
                  </td>
                  <td>{g.type === '*' ? 'everything' : g.type.toLowerCase().replace(/_/g, ' ')}</td>
                  <td>{new Date(g.createdAt).toLocaleString()}</td>
                  <td>
                    <button className="danger" onClick={() => void send({ type: 'revoke_grants', domain: g.domain, permission: g.type }).then(load)}>
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {grants.length > 0 && (
          <p>
            <button className="danger" onClick={() => void send({ type: 'revoke_grants' }).then(load)}>
              Revoke all
            </button>
          </p>
        )}
      </section>

      <section className="card">
        <h2>Site rules</h2>
        <p className="muted">One domain per line. Use *.example.com to include subdomains.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label>
            <strong>Never allow</strong>
            <textarea rows={5} style={{ width: '100%' }} value={blocked} onChange={(e) => setBlocked(e.target.value)} onBlur={() => void update({ blockedDomains: lines(blocked) })} />
          </label>
          <label>
            <strong>Always ask (no "always allow")</strong>
            <textarea rows={5} style={{ width: '100%' }} value={force} onChange={(e) => setForce(e.target.value)} onBlur={() => void update({ forcePromptDomains: lines(force) })} />
          </label>
        </div>
      </section>

      <section className="card">
        <h2>Permission history</h2>
        {audit.length === 0 ? (
          <p className="muted">No permission decisions yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Site</th>
                <th>Action</th>
                <th>Decision</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {[...audit]
                .reverse()
                .slice(0, 100)
                .map((a, i) => (
                  <tr key={i}>
                    <td>{new Date(a.at).toLocaleString()}</td>
                    <td>
                      <code>{a.domain}</code>
                    </td>
                    <td>
                      {a.tool} ({a.type.toLowerCase().replace(/_/g, ' ')})
                    </td>
                    <td style={{ color: a.decision === 'allowed' ? 'var(--ok)' : 'var(--bad)' }}>{a.decision}</td>
                    <td>{a.via}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
        {audit.length > 0 && (
          <p>
            <button onClick={() => void send({ type: 'clear_audit' }).then(load)}>Clear history</button>
          </p>
        )}
      </section>
    </>
  )
}
