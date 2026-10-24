import React from 'react'
import ReactDOM from 'react-dom/client'
import '../ui/styles.css'
import { PromptCard } from '../ui/PromptCard'

function ApproveWindow() {
  const id = new URLSearchParams(location.search).get('id') ?? ''
  return (
    <main style={{ padding: 16 }}>
      <PromptCard id={id} onDone={() => window.close()} />
    </main>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ApproveWindow />
  </React.StrictMode>,
)
