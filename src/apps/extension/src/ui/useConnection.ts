import { useEffect, useState } from 'react'
import type { ConnectionState } from '../background/nativePort'

export function useConnection(): ConnectionState | undefined {
  const [state, setState] = useState<ConnectionState>()
  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'get_status' }).then(setState)
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes.connection) setState(changes.connection.newValue as ConnectionState)
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => chrome.storage.onChanged.removeListener(onChange)
  }, [])
  return state
}
