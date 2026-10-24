// Error codes are documented in schemas/errors.json.
export type ErrorCode =
  | 'invalid_args'
  | 'unknown_tool'
  | 'internal_error'
  | 'tab_not_found'
  | 'restricted_page'
  | 'navigation_failed'
  | 'debugger_attach_failed'
  | 'element_not_found'
  | 'script_error'
  | 'dialog_open'
  | 'permission_denied'
  | 'domain_changed'
  | 'blocked_domain'
  | 'cancelled'
  | 'timeout'

export class ToolError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ToolError'
  }
}

export function toToolError(err: unknown): ToolError {
  if (err instanceof ToolError) return err
  const message = err instanceof Error ? err.message : String(err)
  if (/No tab with id/i.test(message)) return new ToolError('tab_not_found', message)
  if (/Cannot access|cannot be scripted|chrome:\/\/|extensions gallery/i.test(message)) {
    return new ToolError('restricted_page', message)
  }
  return new ToolError('internal_error', message)
}
