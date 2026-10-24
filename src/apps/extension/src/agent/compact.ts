import type { Block, Message } from './types'

export const IMAGE_PLACEHOLDER = '[An earlier screenshot was removed to save space. Take a new screenshot if you need to see the page.]'

/**
 * Keeps only the newest `keep` images in the conversation; older ones become a
 * text placeholder. Returns new messages and how many images were dropped.
 */
export function compactImages(messages: Message[], keep: number): { messages: Message[]; removed: number } {
  let seen = 0
  let removed = 0
  const strip = (blocks: Block[]): Block[] =>
    [...blocks].reverse().map((b): Block => {
      if (b.type === 'image') {
        seen++
        if (seen > keep) {
          removed++
          return { type: 'text', text: IMAGE_PLACEHOLDER }
        }
        return b
      }
      if (b.type === 'tool_result') {
        const content = [...b.content].reverse().map((c) => {
          if (c.type !== 'image') return c
          seen++
          if (seen > keep) {
            removed++
            return { type: 'text' as const, text: IMAGE_PLACEHOLDER }
          }
          return c
        })
        return { ...b, content: content.reverse() }
      }
      return b
    }).reverse()
  const out = [...messages].reverse().map((m) => ({ ...m, content: strip(m.content) })).reverse()
  return { messages: out, removed }
}

/** Rough size of a conversation in characters (images counted by data length). */
export function conversationSize(messages: Message[]): number {
  let n = 0
  for (const m of messages)
    for (const b of m.content) {
      if (b.type === 'text') n += b.text.length
      else if (b.type === 'image') n += b.data.length
      else if (b.type === 'tool_use') n += JSON.stringify(b.input).length
      else for (const c of b.content) n += c.type === 'text' ? c.text.length : c.data.length
    }
  return n
}
