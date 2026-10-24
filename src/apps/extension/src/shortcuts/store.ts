export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface Schedule {
  enabled: boolean
  frequency: Frequency
  /** Local time "HH:MM". */
  time: string
  /** 0 = Sunday (weekly). */
  weekday?: number
  /** Day of month (monthly, yearly). */
  day?: number
  /** Month 1-12 (yearly). */
  month?: number
  /** Page to open before running. */
  startUrl?: string
  lastRun?: number
  nextRun?: number
}

export interface Shortcut {
  id: string
  /** Typed as /command in the side panel. */
  command: string
  name: string
  prompt: string
  isWorkflow: boolean
  createdAt: number
  updatedAt: number
  schedule?: Schedule
}

const KEY = 'shortcuts'

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/^\/+/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'shortcut'
  )
}

export async function listShortcuts(): Promise<Shortcut[]> {
  const data = await chrome.storage.local.get(KEY)
  return ((data[KEY] as Shortcut[] | undefined) ?? []).sort((a, b) => a.command.localeCompare(b.command))
}

export async function getShortcut(idOrCommand: string): Promise<Shortcut | undefined> {
  const key = idOrCommand.replace(/^\//, '')
  return (await listShortcuts()).find((s) => s.id === key || s.command === key)
}

export async function saveShortcut(input: Omit<Shortcut, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Shortcut> {
  const all = await listShortcuts()
  const now = Date.now()
  const command = slugify(input.command || input.name)
  if (all.some((s) => s.command === command && s.id !== input.id)) throw new Error(`A shortcut named /${command} already exists.`)
  const existing = input.id ? all.find((s) => s.id === input.id) : undefined
  const sc: Shortcut = {
    ...input,
    command,
    id: existing?.id ?? `sc_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  if (sc.schedule) sc.schedule = { ...sc.schedule, nextRun: sc.schedule.enabled ? nextOccurrence(sc.schedule, new Date(now)).getTime() : undefined }
  const next = all.filter((s) => s.id !== sc.id).concat(sc)
  await chrome.storage.local.set({ [KEY]: next })
  return sc
}

export async function deleteShortcut(id: string): Promise<void> {
  await chrome.storage.local.set({ [KEY]: (await listShortcuts()).filter((s) => s.id !== id) })
}

export async function markRun(id: string, at: number): Promise<Shortcut | undefined> {
  const all = await listShortcuts()
  const sc = all.find((s) => s.id === id)
  if (!sc?.schedule) return sc
  sc.schedule = { ...sc.schedule, lastRun: at, nextRun: sc.schedule.enabled ? nextOccurrence(sc.schedule, new Date(at + 60_000)).getTime() : undefined }
  await chrome.storage.local.set({ [KEY]: all })
  return sc
}

/** Next time (strictly after `from`) a schedule should run, in local time. */
export function nextOccurrence(s: Schedule, from: Date): Date {
  const [hh, mm] = s.time.split(':').map((n) => Number(n) || 0)
  const at = (d: Date) => {
    const x = new Date(d)
    x.setHours(hh, mm, 0, 0)
    return x
  }
  const clampDay = (y: number, m: number, day: number) => Math.min(day, new Date(y, m + 1, 0).getDate())
  switch (s.frequency) {
    case 'daily': {
      const c = at(from)
      if (c <= from) c.setDate(c.getDate() + 1)
      return c
    }
    case 'weekly': {
      const c = at(from)
      const wd = s.weekday ?? 1
      let add = (wd - c.getDay() + 7) % 7
      if (add === 0 && c <= from) add = 7
      c.setDate(c.getDate() + add)
      return c
    }
    case 'monthly': {
      const day = s.day ?? 1
      for (let i = 0; i < 13; i++) {
        const y = from.getFullYear()
        const m = from.getMonth() + i
        const c = at(new Date(y, m, 1))
        c.setDate(clampDay(c.getFullYear(), c.getMonth(), day))
        if (c > from) return c
      }
      break
    }
    case 'yearly': {
      const month = (s.month ?? 1) - 1
      const day = s.day ?? 1
      for (let i = 0; i < 3; i++) {
        const y = from.getFullYear() + i
        const c = at(new Date(y, month, 1))
        c.setDate(clampDay(y, month, day))
        if (c > from) return c
      }
      break
    }
  }
  const fallback = new Date(from)
  fallback.setDate(fallback.getDate() + 1)
  return fallback
}

/** Expands "/command extra text" into the shortcut prompt. */
export async function expandCommand(text: string): Promise<{ text: string; shortcut?: Shortcut }> {
  const m = /^\/([a-z0-9-]+)\b\s*([\s\S]*)$/i.exec(text.trim())
  if (!m) return { text }
  const sc = await getShortcut(m[1].toLowerCase())
  if (!sc) return { text }
  const extra = m[2].trim()
  return { text: `${sc.prompt}${extra ? `\n\nAdditional details: ${extra}` : ''}`, shortcut: sc }
}
