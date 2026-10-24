import { useSyncExternalStore } from 'react'
import { saveState } from '../adapters/progressAdapter.js'

/** { status: 'idle' | 'saving' | 'saved' | 'queued' | 'error', pending, message } for the "Saved" indicator. */
export function useSaveState() {
  return useSyncExternalStore(saveState.subscribe, saveState.getState)
}
