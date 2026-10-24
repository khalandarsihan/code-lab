import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The build goes straight into the Frappe app, which serves it at /codelab.
// `base: './'` keeps every asset path relative, so the bundle works wherever it is hosted.
// Modes: default = local demo (JSON lessons + localStorage); `--mode frappe` = talks to a Frappe site.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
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
    plugins: [react()],
    worker: { format: 'es' },
    build: { outDir: '../codelab/public/frontend', emptyOutDir: true },
    server: { port: 5173, proxy: mode === 'frappe' ? proxied : undefined },
    preview: { port: 4173 },
  }
})
