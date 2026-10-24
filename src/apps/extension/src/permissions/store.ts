import { DEFAULT_SETTINGS, type AuditEntry, type Grant, type PermissionType, type Settings } from './types'

const SETTINGS_KEY = 'settings'
const GRANTS_KEY = 'grants'
const AUDIT_KEY = 'audit'
const MAX_AUDIT = 500

export async function getSettings(): Promise<Settings> {
  const data = await chrome.storage.local.get(SETTINGS_KEY)
  return { ...DEFAULT_SETTINGS, ...((data[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {}) }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  await chrome.storage.local.set({ [SETTINGS_KEY]: next })
  return next
}

/** Normalizes a hostname for permission matching ("www." is ignored). */
export function normalizeDomain(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
}

/** Matches a domain against a pattern; "*.example.com" also matches example.com. */
export function domainMatches(pattern: string, domain: string): boolean {
  const p = normalizeDomain(pattern)
  const d = normalizeDomain(domain)
  if (!p) return false
  if (p.startsWith('*.')) {
    const base = p.slice(2)
    return d === base || d.endsWith('.' + base)
  }
  return p === d
}

export function inList(list: string[], domain: string): boolean {
  return list.some((p) => domainMatches(p, domain))
}

export async function getGrants(): Promise<Grant[]> {
  const data = await chrome.storage.local.get(GRANTS_KEY)
  return (data[GRANTS_KEY] as Grant[] | undefined) ?? []
}

export async function hasGrant(domain: string, type: PermissionType): Promise<boolean> {
  const d = normalizeDomain(domain)
  return (await getGrants()).some((g) => normalizeDomain(g.domain) === d && (g.type === type || g.type === '*'))
}

export async function addGrant(domain: string, type: PermissionType | '*', source: string): Promise<void> {
  const grants = await getGrants()
  const d = normalizeDomain(domain)
  if (grants.some((g) => normalizeDomain(g.domain) === d && g.type === type)) return
  grants.push({ domain: d, type, createdAt: Date.now(), source })
  await chrome.storage.local.set({ [GRANTS_KEY]: grants })
}

export async function revokeGrants(filter: { domain?: string; type?: PermissionType | '*' } = {}): Promise<number> {
  const grants = await getGrants()
  const keep = grants.filter(
    (g) => !((filter.domain === undefined || normalizeDomain(g.domain) === normalizeDomain(filter.domain)) && (filter.type === undefined || g.type === filter.type)),
  )
  await chrome.storage.local.set({ [GRANTS_KEY]: keep })
  return grants.length - keep.length
}

let auditQueue: Promise<void> = Promise.resolve()

export function audit(entry: AuditEntry): Promise<void> {
  auditQueue = auditQueue.then(async () => {
    const data = await chrome.storage.local.get(AUDIT_KEY)
    const log = ((data[AUDIT_KEY] as AuditEntry[] | undefined) ?? []).concat(entry)
    if (log.length > MAX_AUDIT) log.splice(0, log.length - MAX_AUDIT)
    await chrome.storage.local.set({ [AUDIT_KEY]: log })
  })
  return auditQueue
}

export async function getAudit(): Promise<AuditEntry[]> {
  const data = await chrome.storage.local.get(AUDIT_KEY)
  return (data[AUDIT_KEY] as AuditEntry[] | undefined) ?? []
}

export async function clearAudit(): Promise<void> {
  await chrome.storage.local.set({ [AUDIT_KEY]: [] })
}
