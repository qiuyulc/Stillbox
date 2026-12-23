import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const fromRoot = (name: string) => fileURLToPath(new URL(name, import.meta.url))
export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  plugins: [react()],
  build: isSsrBuild ? {
    outDir: '.ssr', copyPublicDir: false, emptyOutDir: true,
  } : {
    outDir: fromRoot('../docs/'),
    emptyOutDir: true,
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: {
      input: Object.fromEntries(['index', 'en', 'guide', 'guide-en'].map(name => [name, fromRoot(name + '.html')])),
    },
  },
}))
