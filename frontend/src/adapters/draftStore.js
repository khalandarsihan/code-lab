// localStorage helpers shared by the adapters: a JSON map under one key, and the draft (unsent code) store.

export function readAll(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

export function writeAll(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the app still works, progress just isn't kept */
  }
}

/** Draft (unsaved code) storage under one localStorage key. The Frappe adapter uses a key per user. */
export function createDraftStore(key) {
  return {
    async getDraft(lessonId) {
      return readAll(key)[lessonId] ?? null
    },
    async saveDraft(lessonId, code) {
      const all = readAll(key)
      all[lessonId] = code
      writeAll(key, all)
    },
    async clearDraft(lessonId) {
      const all = readAll(key)
      delete all[lessonId]
      writeAll(key, all)
    },
  }
}
