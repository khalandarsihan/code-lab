// Copies Blockly's media files (cursors, sounds) from node_modules into public/blockly-media so the app serves them
// itself (nothing is loaded from a CDN at runtime). Runs after `npm install` (see "postinstall").
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'blockly', 'media')
const dest = join(root, 'public', 'blockly-media')
if (!existsSync(src)) {
  console.log('[copy-blockly-media] blockly not installed yet, skipping')
  process.exit(0)
}
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
cpSync(src, dest, { recursive: true })
console.log('[copy-blockly-media] copied Blockly media to public/blockly-media')
