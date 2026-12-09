import path from 'node:path'
import { defineConfig } from 'vite'

const NOT_PROD =
  'Refusing to build: NODE_ENV=%s makes import.meta.env.DEV true, so every dev gate (closedReasons dev, window.__rsvp) would ship. Unset NODE_ENV or use `pnpm build`.'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const isHostBuild = command === 'build' && mode === 'host'
  // Vite gives DEV=true to any build whose NODE_ENV is not "production" (`NODE_ENV=development vite build`); unset is fine, Vite defaults it to production before this runs.
  if (command === 'build' && process.env.NODE_ENV && process.env.NODE_ENV !== 'production') {
    throw new Error(NOT_PROD.replace('%s', process.env.NODE_ENV))
  }
  return {
    server: { port: 5173, strictPort: true },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    // `vite build --mode host` is a second pass that adds the host dashboard (/host/) to the same dist/. It is a separate build
    // so the guest invitation's output stays byte-identical: with both pages in one build Rollup splits a shared
    // modulepreload-polyfill chunk out of the guest entry.
    build: isHostBuild
      ? { emptyOutDir: false, copyPublicDir: false, rollupOptions: { input: { host: path.resolve(import.meta.dirname, 'host/index.html') } } }
      : {},
    plugins: [
      {
        // A NODE_ENV=development line in a .env file flips NODE_ENV after this config has loaded, so the check above never sees it; the resolved isProduction does.
        name: 'build-guard',
        apply: 'build',
        configResolved(c) {
          if (!c.isProduction) throw new Error(NOT_PROD.replace('%s', process.env.NODE_ENV ?? 'development'))
        },
      },
    ],
  }
})
