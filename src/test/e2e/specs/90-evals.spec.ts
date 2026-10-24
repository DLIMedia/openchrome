import fs from 'node:fs'
import path from 'node:path'
import { test, expect, openTestbed, setSettings, testbedState } from '../lib/fixtures'
import { EXTENSION_ID, REPO_ROOT } from '../lib/paths'

// Live evaluation of the side panel assistant with a real model.
//   OPENCHROME_EVAL=1 ANTHROPIC_API_KEY=... pnpm --dir test/e2e test specs/90-evals.spec.ts
// or OPENCHROME_EVAL_PROVIDER=openai OPENAI_BASE_URL=... OPENAI_API_KEY=... OPENCHROME_EVAL_MODEL=...
// OPENCHROME_EVAL_ONLY=id1,id2 limits tasks; OPENCHROME_EVAL_MIN sets the pass-rate gate (default 0.7).

interface Task {
  id: string
  page: string
  prompt: string
  check: string
  answer?: string
  timeoutSec?: number
}

const enabled = process.env.OPENCHROME_EVAL === '1'
const provider = process.env.OPENCHROME_EVAL_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'openai')
const tasks: Task[] = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'test/evals/tasks.json'), 'utf8')).tasks
const only = process.env.OPENCHROME_EVAL_ONLY?.split(',')
const selected = only ? tasks.filter((t) => only.includes(t.id)) : tasks

test.describe('live evals', () => {
  test.skip(!enabled, 'set OPENCHROME_EVAL=1 and provider credentials to run')

  test('side panel assistant completes testbed tasks', async ({ oc }) => {
    test.setTimeout(selected.length * 200_000)
    await setSettings(oc, { permissionMode: 'skip_all_permission_checks' })
    const agentSettings =
      provider === 'anthropic'
        ? { provider: 'anthropic', anthropicKey: process.env.ANTHROPIC_API_KEY, ...(process.env.OPENCHROME_EVAL_MODEL ? { anthropicModel: process.env.OPENCHROME_EVAL_MODEL } : {}) }
        : { provider: 'openai', openaiBaseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', openaiKey: process.env.OPENAI_API_KEY ?? '', openaiModel: process.env.OPENCHROME_EVAL_MODEL ?? 'gpt-4.1' }
    await oc.sw.evaluate((s) => chrome.storage.local.set({ agentSettings: { maxSteps: 30, maxTokens: 4096, keepImages: 3, ...s } }), agentSettings)

    const results: { id: string; pass: boolean; seconds: number; reason?: string; answer?: string }[] = []
    for (const task of selected) {
      const started = Date.now()
      const { page, tabId } = await openTestbed(oc, task.page)
      page.on('dialog', () => {})
      const panel = await oc.context.newPage()
      let pass = false
      let reason: string | undefined
      let answer = ''
      try {
        await panel.goto(`chrome-extension://${EXTENSION_ID}/sidepanel.html?tabId=${tabId}`)
        await panel.getByRole('textbox', { name: 'Message' }).fill(task.prompt)
        await panel.getByRole('textbox', { name: 'Message' }).press('Enter')
        await expect(panel.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: (task.timeoutSec ?? 180) * 1000 })
        const error = await panel.getByTestId('agent-error').textContent().catch(() => null)
        if (error) throw new Error(`agent error: ${error}`)
        answer = (await panel.getByTestId('assistant-text').last().textContent().catch(() => '')) ?? ''
        const s = await testbedState(page)
        const checked = await page.evaluate(([expr, state]) => Boolean(new Function('s', `return (${expr})`)(state)), [task.check, s] as const)
        if (!checked) reason = 'state check failed'
        else if (task.answer && !answer.includes(task.answer)) reason = `answer missing "${task.answer}"`
        else pass = true
      } catch (err) {
        reason = (err as Error).message.split('\n')[0]
      }
      results.push({ id: task.id, pass, seconds: Math.round((Date.now() - started) / 1000), reason, answer: answer.slice(0, 300) })
      console.log(`${pass ? 'PASS' : 'FAIL'} ${task.id}${reason ? ` — ${reason}` : ''}`)
      await panel.close()
      await page.close()
    }

    const passed = results.filter((r) => r.pass).length
    const rate = passed / results.length
    const outDir = path.join(REPO_ROOT, 'test/evals/results')
    fs.mkdirSync(outDir, { recursive: true })
    fs.writeFileSync(path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify({ provider, model: process.env.OPENCHROME_EVAL_MODEL, rate, results }, null, 2))
    console.log(`Pass rate: ${passed}/${results.length} (${Math.round(rate * 100)}%)`)
    expect(rate).toBeGreaterThanOrEqual(Number(process.env.OPENCHROME_EVAL_MIN ?? 0.7))
  })
})
