/// <reference types="vitest/config" />
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { buildProblem } from './src/config/buildCheck.ts'
import vercel from './vercel.json' with { type: 'json' }

/** Stops a build that must not be deployed, e.g. one that would ship the test sign-in. */
function buildCheck(): Plugin {
  return {
    name: 'pg-build-check',
    apply: 'build',
    configResolved({ mode, envDir }) {
      const problem = buildProblem(loadEnv(mode, envDir || process.cwd(), ['VITE_', 'VERCEL_ENV']))
      if (problem) throw new Error(`Build stopped: ${problem}`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    buildCheck(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  preview: {
    // `npm run preview` sends the live site's headers, so a blocked resource shows up before deploying.
    headers: Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value])),
  },
  test: {
    // Only this checkout's tests: .claude/worktrees holds other sessions' checkouts.
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
