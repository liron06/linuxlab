import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { normalizeBase } from './src/config/base'
import { loadCourses } from './src/features/courses/load'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

function validateCatalog(): Plugin {
  return {
    name: 'validate-linuxlab-catalog',
    apply: 'build',
    buildStart() {
      const root = 'content/courses'
      const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.(json|md|sh|c|h)$/.test(file))
        .map((file) => [file.replaceAll('\\', '/'), readFileSync(join(root, file), 'utf8')])
      loadCourses(Object.fromEntries(files))
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: normalizeBase(loadEnv(mode, process.cwd(), '').APP_BASE_PATH),
  plugins: [react(), tailwind(), validateCatalog()],
  server: { headers },
  preview: { headers },
  optimizeDeps: { exclude: ['unkernel/web'] },
  build: { target: 'es2022' },
}))
