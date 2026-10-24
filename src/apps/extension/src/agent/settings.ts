import { anthropicProvider } from './providers/anthropic'
import { mockProvider } from './providers/mock'
import { openAIProvider } from './providers/openai'
import { DEFAULT_AGENT_SETTINGS, type AgentSettings, type Provider } from './types'

const KEY = 'agentSettings'

export async function getAgentSettings(): Promise<AgentSettings> {
  const data = await chrome.storage.local.get(KEY)
  return { ...DEFAULT_AGENT_SETTINGS, ...((data[KEY] as Partial<AgentSettings> | undefined) ?? {}) }
}

export async function updateAgentSettings(patch: Partial<AgentSettings>): Promise<AgentSettings> {
  const next = { ...(await getAgentSettings()), ...patch }
  await chrome.storage.local.set({ [KEY]: next })
  return next
}

/** Builds the configured provider, or explains what is missing. */
export function createProvider(s: AgentSettings): Provider | string {
  switch (s.provider) {
    case 'anthropic':
      if (!s.anthropicKey) return 'Add your Anthropic API key in Settings → Assistant.'
      return anthropicProvider(s.anthropicKey, s.anthropicModel || DEFAULT_AGENT_SETTINGS.anthropicModel)
    case 'openai':
      if (!s.openaiBaseUrl) return 'Add the API base URL in Settings → Assistant.'
      if (!s.openaiModel) return 'Choose a model in Settings → Assistant.'
      return openAIProvider(s.openaiBaseUrl, s.openaiKey, s.openaiModel)
    case 'mock':
      return mockProvider()
    default:
      return 'Choose a model provider in Settings → Assistant to use the side panel assistant.'
  }
}
