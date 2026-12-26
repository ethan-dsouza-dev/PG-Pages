# Backend: Accounts, Sync and Hosting

**Status:** Phases 1 (hosting setup) and 2 (sign-in) are built. Phases 3 to 5 are not (§7).
**Source:** [PROJECT_BRIEF.md](PROJECT_BRIEF.md) §5 and §7 (Supabase, Google sign-in, last-write-wins sync), [landing-page-functionality.md](landing-page-functionality.md) LP-2.5 / LP-2.6, and [local-save-functionality.md](local-save-functionality.md) §7 and §8.
**Scope:** Real sign-in, saving PG Pages to an account, syncing them between devices, and hosting all of it for free.

Requirement IDs (`BE-x.y`) are for reference in briefs, PRs, and tests.

**Decided with the product owner:**
- The database is Supabase Postgres (§3).
- The live site requires sign-in (BE-2.7).
- Signing out removes the account's pages from the browser, but only once they are uploaded (BE-5.3).
- No paid ads for now. The project moves to a paid Vercel plan before any run (§6).

---

## 1. Shape of the system

```
Browser (Vite + React)
  page store ── local save ── Dexie (IndexedDB)      every read and write, as today
                                 │
                             sync engine             background, only when signed in
                                 │ HTTPS + the user's token
Supabase (free) ─────────────────┘
  Auth: Google sign-in, sessions
  Postgres: pages, user_settings, guarded by Row Level Security

Vercel (Hobby)
  static hosting of the built app
  /api: small functions, only for work that needs a secret or a schedule
```

- **BE-1.1 No API server for page data.** The browser talks to Supabase directly. Postgres checks every request against the user's token (BE-3.2), so a Vercel function in between would add latency and a second place for access bugs without adding protection.
- **BE-1.2 What `/api` is for.** Vercel functions are for things the browser can't be trusted with. At first that is one daily keep-alive (BE-6.3). Google Calendar refresh tokens go here later. Guided Day Planning needs none: it is scripted (GP-1.2).
- **BE-1.3 Local-first stays.** The screen never waits on the network, except the first load on a new device (BE-4.3). If Supabase is down or paused, a signed-in user keeps working and changes upload later.

**Why not the alternatives**

| Option | Why not |
|---|---|
| Express/Fastify on Vercel + a separate database + an auth library | We would write and maintain sessions, OAuth callbacks and access checks that Supabase already provides |
| Move to Next.js | A rewrite of the app shell for server rendering the brief rules out (§3) |
| Firebase | Workable, but the brief, specs and code interfaces already assume Supabase |

---

## 2. Sign-in

- **BE-2.1 Provider.** Supabase Auth with Google, scopes `openid email profile` only. The client is created with `flowType: 'pkce'`; the library's default is the implicit flow, so this must be set explicitly.
- **BE-2.2 Interface change.** `AuthProvider` can't stay as it is. Google sign-in **leaves the page and comes back**, so `signInWithGoogle()` never resolves with a user, and restoring a session is asynchronous:

```ts
export interface AuthProvider {
  /** The saved session, if any. Also completes a sign-in when returning from Google. */
  restoreSession(): Promise<AuthUser | null>
  /** Starts sign-in. A redirecting provider leaves the page; the result arrives through onChange. */
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  /** Signed in, signed out (including from another tab), or session ended. Returns an unsubscribe function. */
  onChange(listener: (user: AuthUser | null) => void): () => void
}
```

- **BE-2.3 New `restoring` status.** `AuthStatus` gains `'restoring'`, shown as the existing loading state, so a signed-in user doesn't see the sign-in page flash on reload.
- **BE-2.4 Offline is not signed out.** If the session can't be refreshed because the network failed, the app opens with the last known user and their local pages. Only a real rejection from Supabase, or the user signing out, returns to the sign-in page. The app waits at most 3 seconds for Supabase at start.
- **BE-2.5 Mock provider stays** for tests and for development without a Supabase project. The real one is used when the Supabase env vars are set. The "Test sign-in" notice shows only with the mock. A production build with `VITE_AUTH_ENABLED=true` and no Supabase vars must fail rather than ship the mock. `src/config/buildCheck.ts` enforces this, and also refuses any key that isn't the publishable one.
- **BE-2.6 Profile.** Name and email come from the Google profile on the Supabase user. No profile table until something needs one.
- **BE-2.7 The live site requires sign-in.** Production sets `VITE_AUTH_ENABLED=true`. The flag stays, so development can still run signed out. For the live site this replaces the brief's "usable signed-out" (§5).

---

## 3. Database

- **BE-3.1 One row per PG Page, stored whole as JSON.** This matches the Dexie row (LS-2.2) and replaces the brief's `events` table: the app's unit is now a `PGPage`, and splitting it into tables would mean maintaining two data models while they still change often.

```sql
create table public.pages (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  id          uuid not null,
  page        jsonb not null,
  sort_order  integer not null,
  format      integer not null default 1,           -- shape of `page` (BE-3.5)
  revision    bigint not null default 1,            -- set by trigger
  edited_at   timestamptz not null,                 -- when the user made the change
  updated_at  timestamptz not null default now(),   -- set by trigger
  deleted_at  timestamptz,                          -- tombstone (LS-8.4)
  primary key (user_id, id),
  check (page ->> 'id' = id::text),
  check (octet_length(page::text) <= 4000000)
);

create table public.user_settings (
  user_id      uuid primary key default auth.uid() references auth.users on delete cascade,
  gallery_wall jsonb,                               -- per user (LP-8.2)
  updated_at   timestamptz not null default now()
);

create function public.stamp_page() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.pages where user_id = new.user_id) >= 50 then
      raise exception 'page limit reached';
    end if;
    new.revision := 1;
  else
    new.revision := old.revision + 1;
  end if;
  new.updated_at := now();
  new.edited_at := least(new.edited_at, now());     -- a fast clock can't win forever
  return new;
end $$;

create trigger stamp_page before insert or update on public.pages
  for each row execute function public.stamp_page();

alter table public.pages enable row level security;
alter table public.user_settings enable row level security;

create policy "own pages" on public.pages for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own settings" on public.user_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.pages, public.user_settings from anon, authenticated;
grant select, insert, update on public.pages, public.user_settings to authenticated;
```

- **BE-3.2 Row Level Security is the access control.** The publishable key ships in the app and is not a secret. Tests must prove, with two users and a signed-out client, that nobody can read, insert or change another user's rows.
- **BE-3.3 What syncs.** Pages, their order, and the gallery wall. The shown page and day sheet hours stay per device (LS-1, LS-5.1).
- **BE-3.4 Migrations** live in `supabase/migrations/` and are applied with the Supabase CLI, never by hand in the dashboard.
- **BE-3.5 Newer data, older app.** A tab left open may run an old build. If a row's `format` is higher than the app knows, the app leaves that page alone and asks the user to reload. It never writes over it.

---

## 4. Sync

A `SyncingRepository` wraps the Dexie repository behind the existing `PageRepository` interface, so the UI doesn't change.

- **BE-4.1 Uploading.** Local save is unchanged (500 ms). Changed pages are marked waiting in Dexie and uploaded after **5 s** without changes, when the tab is hidden, and when the network returns. The longer wait matters because pages are big: the demo page is about **240 KB** of JSON (803 stored task occurrences).
  - Browsers cap requests that outlive a closing tab at 64 KB, so an upload on close can't be relied on. The waiting mark survives in Dexie and the upload happens at next open.
- **BE-4.2 Downloading.** On start, on tab focus, and when the network returns: fetch only `id, revision, deleted_at` for every page, then the full content of those that changed. No live connection in the first version.
- **BE-4.3 First load on a new device.** With no local pages, the app waits for the first download before showing anything. The demo page is created only when the account is confirmed to have no pages. If the download fails, it shows "Couldn't load your pages" with Retry, not the demo.
- **BE-4.4 Detecting conflicts.** Each local row remembers the `revision` it is based on. An upload updates the row only `where revision = <that revision>`. No row updated means another device saved first.
- **BE-4.5 Resolving conflicts.** The later `edited_at` wins for the whole page (brief §7). The losing copy is kept in a local Dexie table for 30 days, so nothing is silently destroyed.
- **BE-4.6 The daily reset never wins a conflict.** Opening a laptop in the morning runs the reset on yesterday's copy (LS-3.5). By time alone, that automatic change would be "later" than edits made on a phone last night and erase them. So local save marks changes made only by the reset as automatic. On conflict the server's page is taken and the reset is run again on it.
- **BE-4.7 Loaded revision travels with the page.** Local save must hand back the revision each page was *loaded* at. Otherwise a download landing in Dexie just before a pending save would be overwritten by a page built on the older copy, while looking up to date. This needs a small change to `StoredPage` and to the snapshot in `src/store/localSave.ts`.
- **BE-4.8 Status.** A quiet line shows "Saved", "Saving…" or "Offline, will sync later".

**Known limit:** two devices editing the *same page* while one is offline keep only one side. Items already have ids, so merging item by item can come later without changing the database.

---

## 5. Accounts on one browser

This changes LS-7.1 ("one store per browser"), which would upload one person's pages into the next person's account on a shared computer.

- **BE-5.1 One local database per account.** Signed-out data stays in `pg-pages`; an account uses `pg-pages-<user id>`. `createDexieRepository(name)` already takes a name.
- **BE-5.2 First sign-in.** Nothing is carried over from `pg-pages`. The live site has no signed-out use (BE-2.7), so those pages exist only in development. A new account starts with the demo page (BE-4.3).
- **BE-5.3 Sign-out.** The app uploads what is waiting, and once Supabase has confirmed every page, deletes that account's local database and signs out.
  - Pages that haven't uploaded are **never** deleted. If the upload fails (offline, Supabase down), the app says so and offers **Stay signed in** or **Sign out anyway**. Signing out anyway leaves the pages in that account's local database, not shown to anyone else using the app. They upload the next time that account signs in on this browser.
  - If Supabase ends the session itself, local pages are kept in the same way.
- **BE-5.4 Delete account.** A database function deletes the caller's own `auth.users` row; pages and settings go with it (`on delete cascade`). The user confirms first. This is needed before opening sign-up to the public.

---

## 6. Hosting for free

Limits checked 2026-12-25.

| | Free allowance | What it means here |
|---|---|---|
| Vercel Hobby | 100 GB transfer and 1M function calls a month | Far more than needed; page data doesn't pass through it |
| Supabase Free | 500 MB database, 50,000 monthly users, 5 GB egress, 2 active projects | Storage runs out first: roughly 2,000 demo-sized pages before Postgres compression |

- **BE-6.1 Projects.** Two Supabase projects: production, and development (local work and Vercel previews). Production allows only its exact redirect URL. The preview wildcard goes in development only.
- **BE-6.2 Configuration.**

| Variable | Where | Secret? |
|---|---|---|
| `VITE_AUTH_ENABLED` | Vercel, `.env.local` | No |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel (different for production and preview), `.env.local` | No |
| `CRON_SECRET` | Vercel only | **Yes**, never with a `VITE_` prefix |
| Google client secret | Supabase dashboard only | **Yes** |

  Use the new `sb_publishable_…` key. Supabase is retiring the older `anon` key in early 2027. The repository is public, so no secret may ever be committed.
- **BE-6.3 Keep-alive.** Supabase pauses free projects after about a week of low activity. A daily Vercel cron calls `/api/keep-alive`, which checks `CRON_SECRET` and makes a few small database requests. Supabase says "a few" requests a day is *typically* enough, so this is likely but not guaranteed to work. A paused project can be restored from the dashboard for up to a year.
- **BE-6.4 Backups.** The free plan has none. Export the database before every migration, and keep exports out of the public repository.
- **BE-6.5 Security headers.** `vercel.json` sets a Content Security Policy that allows scripts only from the app and connections only to the app and `*.supabase.co`. `npm run preview` sends the same headers. Session tokens live in browser storage, so blocking injected scripts matters.

### Risks to know about

- **Ads and Vercel's terms.** Hobby is for "personal or non-commercial use" ([terms](https://vercel.com/legal/terms), §4). The gallery shows only placeholder ads for now. **Move to a paid Vercel plan before the first paid ad goes live.**
- **AI training clause.** The same terms (§3) say Hobby content may be used for AI training. Page data goes straight to Supabase and never through Vercel; keep it that way, especially for wellness answers (GP-1.5).
- **Encryption (LP-11.1)** means HTTPS plus encryption at rest, as LS-2.6 decided. The project owner can still read pages in the Supabase dashboard; a privacy notice should say so.

---

## 7. Build order

Each phase is one PR and leaves the app working.

1. **Prepare hosting.** `vercel.json`, security headers, and the build check from BE-2.5. Preview deployments work with sign-in off. Production has sign-in on, so its build fails until phase 2 adds real sign-in.
2. **Real sign-in.** Supabase projects, Google client, the new `AuthProvider` (§2), one local database per account (BE-5.1). Production can go live for invited testers. Until phase 4 there is nowhere to upload to, so **sign-out keeps local pages**.
3. **Database.** Migration and the access tests (§3).
4. **Sync.** The syncing repository, conflict rules, and removing pages on sign-out (§4, BE-5.3).
5. **Upkeep.** Keep-alive, delete account, privacy notice. Then open sign-up beyond invited testers.

New dependency: `@supabase/supabase-js` (already in the brief). The brief also lists TanStack Query for sync; this design doesn't need it, because the UI reads from the local store and never from the network.

**Set up by the project owner** (accounts and secrets): the Vercel project, two Supabase projects, and a Google Cloud OAuth client whose redirect URI is the callback URL shown on Supabase's Google provider page.

---

## 8. Acceptance criteria

1. Sign in with Google, reload: still signed in, with no flash of the sign-in page.
2. Edit a page on a laptop, open the app on a phone with the same account: the edit is there.
3. Edit offline, close the tab, reopen online: the edit uploads.
4. Edit on a phone at night, open a laptop that was closed since yesterday: the phone's edits survive the daily reset.
5. User A signs out and user B signs in on the same browser: B sees none of A's pages, and none reach B's account.
   - If A signs out with changes that couldn't upload, those changes are still there, and upload, when A signs in again.
6. User B's token can't read or change user A's rows.
7. With Supabase unreachable, a signed-in user can still open and edit their pages.
8. A new device with a failed first download shows Retry, and no demo page is uploaded.

---

## 9. Resolved questions

| ID | Question | Affects |
|---|---|---|
| ~~BE-OQ-1~~ | ~~Will the gallery run paid ads?~~ **Resolved:** not in the near future; move to a paid Vercel plan first. | §6 |
| ~~BE-OQ-2~~ | ~~Must production require sign-in?~~ **Resolved:** yes. See BE-2.7. | §2, §5 |
| ~~BE-OQ-3~~ | ~~On sign-out, remove the account's pages from that browser?~~ **Resolved:** yes, once uploaded. See BE-5.3. | §5 |
