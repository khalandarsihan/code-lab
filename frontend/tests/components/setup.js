import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import i18n from '../../src/i18n/index.js'

afterEach(async () => {
  cleanup()
  document.documentElement.dir = 'ltr'
  await i18n.changeLanguage('en')
})
