import { Fragment, useState, type ReactNode } from 'react'
import type { Message, ToolResultBlock, ToolUseBlock } from '../agent/types'
import { IMAGE_PLACEHOLDER } from '../agent/compact'

/** Minimal formatting: paragraphs, `code`, **bold** and bullet lines. */
export function RichText({ text }: { text: string }) {
  const inline = (s: string, key: number): ReactNode[] =>
    s.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
      if (/^`[^`]+`$/.test(part)) return <code key={`${key}-${i}`}>{part.slice(1, -1)}</code>
      if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong>
      return <Fragment key={`${key}-${i}`}>{part}</Fragment>
    })
  return (
    <div className="rich">
      {text.split(/\n{2,}/).map((para, i) =>
        /^\s*[-*] /.test(para) && para.split('\n').every((l) => /^\s*[-*] /.test(l)) ? (
          <ul key={i}>
            {para.split('\n').map((l, j) => (
              <li key={j}>{inline(l.replace(/^\s*[-*] /, ''), j)}</li>
            ))}
          </ul>
        ) : (
        <p key={i}>
          {para.split('\n').map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(line, j)}
            </Fragment>
          ))}
        </p>
        ),
      )}
    </div>
  )
}

function argSummary(call: ToolUseBlock): string {
  const a = call.input as Record<string, any>
  const short = (v: unknown, n = 60) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v)
    return s.length > n ? s.slice(0, n - 1) + '…' : s
  }
  switch (call.name) {
    case 'computer': {
      const target = a.ref ? ` ${a.ref}` : a.coordinate ? ` (${a.coordinate.join(', ')})` : ''
      const text = a.text ? ` "${short(a.text, 40)}"` : ''
      const dir = a.scroll_direction ? ` ${a.scroll_direction}` : ''
      return `${a.action}${target}${text}${dir}`
    }
    case 'navigate':
    case 'tabs_create':
      return a.url ? short(a.url) : ''
    case 'form_input':
      return `${a.ref} = ${short(a.value, 40)}`
    case 'find':
      return `"${short(a.query)}"`
    case 'read_page':
      return a.filter === 'interactive' ? 'interactive' : a.ref_id ? `under ${a.ref_id}` : ''
    case 'javascript_tool':
      return short(a.text)
    case 'update_plan':
      return (a.domains ?? []).join(', ')
    default:
      return ''
  }
}

const LABELS: Record<string, string> = {
  computer: 'Computer',
  navigate: 'Navigate',
  read_page: 'Read page',
  get_page_text: 'Read text',
  find: 'Find',
  form_input: 'Fill field',
  tabs_context: 'Tabs',
  tabs_create: 'New tab',
  javascript_tool: 'JavaScript',
  read_console_messages: 'Console',
  read_network_requests: 'Network',
  update_plan: 'Plan',
}

function ToolRow({ call, result }: { call: ToolUseBlock; result?: ToolResultBlock }) {
  const [open, setOpen] = useState(false)
  const text = result?.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join('\n') ?? ''
  const images = result?.content.filter((c) => c.type === 'image') ?? []
  const firstLine = text.split('\n')[0]
  const state = !result ? 'running' : result.isError ? 'error' : 'ok'
  return (
    <div className={`tool tool-${state}`} data-testid="tool-row" data-tool={call.name}>
      <button className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="tool-dot" aria-hidden />
        <span className="tool-name">{LABELS[call.name] ?? call.name}</span>
        <span className="tool-args">{argSummary(call)}</span>
      </button>
      {result && !open && firstLine && <div className="tool-result muted">{firstLine.length > 140 ? firstLine.slice(0, 139) + '…' : firstLine}</div>}
      {open && (
        <div className="tool-detail">
          <pre>{JSON.stringify(call.input, null, 1)}</pre>
          {text && <pre>{text}</pre>}
        </div>
      )}
      {images.map((img, i) =>
        img.type === 'image' ? <img key={i} className="tool-image" src={`data:${img.mimeType};base64,${img.data}`} alt="Screenshot" /> : null,
      )}
    </div>
  )
}

export function Transcript({ messages }: { messages: Message[] }) {
  const results = new Map<string, ToolResultBlock>()
  for (const m of messages) for (const b of m.content) if (b.type === 'tool_result') results.set(b.toolUseId, b)
  return (
    <div className="transcript" data-testid="transcript">
      {messages.map((m, i) => {
        if (m.role === 'user') {
          const texts = m.content.filter((b) => b.type === 'text' && !b.text.startsWith('<system-reminder>'))
          if (texts.length === 0) return null
          return (
            <div key={i} className="msg user" data-testid="user-message">
              {texts.map((b, j) => (b.type === 'text' ? <RichText key={j} text={b.text} /> : null))}
            </div>
          )
        }
        return (
          <div key={i} className="msg assistant">
            {m.content.map((b, j) => {
              if (b.type === 'text') return b.text.trim() && b.text !== IMAGE_PLACEHOLDER ? <div key={j} className="assistant-text" data-testid="assistant-text"><RichText text={b.text} /></div> : null
              if (b.type === 'tool_use') return <ToolRow key={j} call={b} result={results.get(b.id)} />
              return null
            })}
          </div>
        )
      })}
    </div>
  )
}
