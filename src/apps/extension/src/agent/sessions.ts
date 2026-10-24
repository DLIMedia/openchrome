import { compactImages } from './compact'
import type { Message } from './types'

export interface SessionMeta {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface Session extends SessionMeta {
  messages: Message[]
}

const INDEX = 'sessions'
const MAX_SESSIONS = 50

export function newSession(): Session {
  const now = Date.now()
  return { id: `s${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title: 'New chat', createdAt: now, updatedAt: now, messages: [] }
}

export async function listSessions(): Promise<SessionMeta[]> {
  const data = await chrome.storage.local.get(INDEX)
  return ((data[INDEX] as SessionMeta[] | undefined) ?? []).sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function loadSession(id: string): Promise<Session | undefined> {
  const data = await chrome.storage.local.get([INDEX, `session:${id}`])
  const meta = ((data[INDEX] as SessionMeta[] | undefined) ?? []).find((s) => s.id === id)
  const messages = data[`session:${id}`] as Message[] | undefined
  return meta ? { ...meta, messages: messages ?? [] } : undefined
}

/** Persists a session. Images are not stored, to stay within storage limits. */
export async function saveSession(s: Session): Promise<void> {
  const index = (await listSessions()).filter((m) => m.id !== s.id)
  index.unshift({ id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: Date.now() })
  const dropped = index.splice(MAX_SESSIONS)
  await chrome.storage.local.set({ [INDEX]: index, [`session:${s.id}`]: compactImages(s.messages, 0).messages })
  if (dropped.length) await chrome.storage.local.remove(dropped.map((d) => `session:${d.id}`))
}

export async function deleteSession(id: string): Promise<void> {
  const index = (await listSessions()).filter((m) => m.id !== id)
  await chrome.storage.local.set({ [INDEX]: index })
  await chrome.storage.local.remove(`session:${id}`)
}

export function titleFrom(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > 60 ? t.slice(0, 57) + '…' : t || 'New chat'
}
