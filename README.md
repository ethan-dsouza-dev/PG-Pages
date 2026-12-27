# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.
You can also try [the experimental native React Compiler support in plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md#rust-react-compiler) by using `compiler: true` in the plugin options instead of using the Babel plugin.

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

## Database

The Supabase tables are in `supabase/migrations/`. Testing them needs Docker running, and uses a throwaway local database, never a real project:

1. `npm run db:start` starts it (the first time downloads Supabase's Postgres image).
2. `npm run test:db` checks that no user can reach another's data.
3. `npm run sync:start`, then `npm run test:sync`, tests sync with local sign-in too. It leaves test accounts behind, so run `npm run db:reset` before `test:db` again.
4. `npm run db:reset` reapplies the migrations after you change them. `npm run db:stop` shuts it down.

To apply migrations to a real project, development first:

1. `npx supabase login`, once.
2. `npx supabase link`, and pick the project.
3. `npx supabase db push --dry-run --remote` to see what would run, then without `--dry-run` to run it.

## Deploying to Vercel

`vercel.json` holds the build settings and security headers. The plan for accounts and sync is in [specs/backend-functionality.md](specs/backend-functionality.md).

1. In Vercel, import this repository. The build settings are read from `vercel.json`.
2. Under Project Settings → Environment Variables, check that **Enable access to System Environment Variables** is on. The build check needs `VERCEL_ENV` to recognise a live build.
3. Add these variables:

   | Variable | Production | Preview |
   |---|---|---|
   | `VITE_AUTH_ENABLED` | `true` | not set, or `true` to test sign-in |
   | `VITE_SUPABASE_URL` | production project | development project |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | production project | development project |
   | `CRON_SECRET` | a long random value, marked Sensitive | not set |

4. Apply new files in `supabase/migrations/` to the production project **before** merging code that uses them (see Database above).

Vercel calls `/api/keep-alive` once a day, so Supabase doesn't pause the free project. It needs `CRON_SECRET`; make one with `openssl rand -hex 32` and never commit it. Check it under Settings → Cron Jobs → Run, then View Logs.

A build stops with an explanation if it would go live without sign-in, ship the simulated sign-in, or include a key that isn't the publishable one.

To use real sign-in locally, put the development project's values in `.env.local` (see `.env.example`).

To check a build under the live site's security headers: `npm run build`, then `npm run preview`.
