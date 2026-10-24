import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// The build goes straight into the Frappe app, which serves it at /codelab.
// `base: './'` keeps every asset path relative, so the bundle works wherever it is hosted.
// Modes: default = local demo (JSON lessons + localStorage); `--mode frappe` = talks to a Frappe site.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // VITE_BACKEND=frappe|local picks the adapters that get bundled (--mode frappe sets it via .env.frappe).
  const backend = env.VITE_BACKEND === 'frappe' ? 'frappe' : 'local'
  const bench = env.CODELAB_BENCH_URL || 'http://localhost:8000'
  const site = env.CODELAB_BENCH_SITE
  // Dev proxy: only used by `npm run dev:frappe`. Cookies and CSRF then work on one origin.
  const proxied = Object.fromEntries(
    ['/api', '/login', '/assets', '/files', '/private', '/app'].map((path) => [
      path,
      { target: bench, changeOrigin: true, headers: site ? { 'X-Frappe-Site-Name': site } : {} },
    ]),
  )
  return {
    base: './',
    resolve: { alias: { '@backend': fileURLToPath(new URL(`./src/adapters/${backend}`, import.meta.url)) } },
    plugins: [react()],
    worker: { format: 'es' },
    build: { outDir: '../codelab/public/frontend', emptyOutDir: true },
    // fs.allow: the local demo reads codelab/data/courses.json, which sits next to the frontend folder.
    server: { port: 5173, fs: { allow: ['..'] }, proxy: backend === 'frappe' ? proxied : undefined },
    preview: { port: 4173 },
  }
})
