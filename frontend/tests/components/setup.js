import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeAll } from 'vitest'
import { preloadWorkspace } from '../../src/components/Workspace.jsx'
import { preloadTaskWorkspace } from '../../src/tasks/TaskWorkspace.jsx'
import i18n from '../../src/i18n/index.js'

// The workspaces that are fetched on first use (in the app) are ready before a test renders them.
beforeAll(() => Promise.all([...['robot_grid', 'robot_nav', 'circuit'].map(preloadTaskWorkspace), ...['python', 'web', 'sql'].map(preloadWorkspace)]))

afterEach(async () => {
  cleanup()
  document.documentElement.dir = 'ltr'
  await i18n.changeLanguage('en')
})
