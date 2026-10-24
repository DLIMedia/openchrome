interface TestbedApi {
  events: unknown[]
  log(entry: Record<string, unknown>): unknown
  clearEvents(): void
  registerState(name: string, fn: () => unknown): void
  getState(): unknown
  reset(): void
  find(type: string, testid?: string): unknown[]
}

interface Window {
  __testbed?: TestbedApi
}
