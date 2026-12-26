# Local Save: Functional Requirements

**Source:** [PROJECT_BRIEF.md](PROJECT_BRIEF.md) §4 and §7 (Dexie, local-first), plus [landing-page-functionality.md](landing-page-functionality.md) LP-11.3 (everything survives reload) and LP-8.2 / LP-8.5 (ad choices).
**Scope:** Saving PG Pages and a few per-device settings in the browser, so they survive a reload, and loading them back. This is milestone 2 of the brief ("Dexie persistence"). Supabase sync is **out of scope**; it gets its own spec. This spec only makes sure local data is ready for it (LS-8).

Requirement IDs (`LS-x.y`) are for reference in briefs, PRs, and tests. `LP-x.y` and `TW-x.y` IDs point at the landing-page and task-window specs.

**Decided with the product owner:**
- First visit opens the demo page, saved as the user's first page (LS-3.2).
- Storage is IndexedDB through **Dexie** (LS-2.1).
- Pages, the last-shown page, the day sheet hours, and gallery ad choices are saved (LS-1).
- One local store per browser, the same whether signed in or out (LS-7.1).
- Local data relies on the device's own encryption (LS-2.6), the ad week starts Monday 00:00 local time (LS-5.3), persistent storage is requested only where it is silent (LS-2.5), and there is no "clear local data" option yet (LS-1.3).

---

## 1. What is saved

| Data | Saved? | Scope | Notes |
|---|---|---|---|
| Every PG Page (goals, themes, tasks, phases, milestones, boards/folders, name, reset time, last reset) | Yes | Per page | The whole `PGPage` object (LS-2.2) |
| Order of pages in "Other PG Pages" | Yes | Per browser | Creation order today (LP-2.2) |
| Last-shown page (`activePageId`) | Yes | Per browser | LS-3.4 |
| Day sheet hours (LP-3.7) | Yes | Per browser | LS-5.1 |
| Gallery wall and ad swaps (LP-8.2) | Yes | Per browser, until the weekly rotation | LS-5.2 |
| Open task window, instance dialog, menus, hold state | **No** | n/a | UI state; a reload closes them |
| Ad pool and categories | **No** | n/a | App data, not user data; still come from code |
| Stickers (LP-10.2), styles | Later | Per page | Not built yet. IndexedDB can hold PNG blobs when they are (LS-2.4) |

- **LS-1.1 Everything the user changes is saved.** Any change made through the store's actions (check/uncheck, Check All, Reset Day, reset time, create/edit/duplicate/delete items, instances, unschedule, rename/create/switch page, board actions, ad swap, day sheet hours) is saved without the user pressing anything. There is no Save button.
- **LS-1.2 Automatic changes are saved too.** The automatic daily reset (LP-5.3) changes pages without user input; its result is saved like any other change.
- **LS-1.3 No reset or clear option yet.** The app offers no way to clear local data or restart from the demo page. Deleting pages arrives with the delete-page feature (LS-8.4); developers can clear site data in the browser's dev tools. *(Resolves LS-OQ-5.)*

---

## 2. Storage

- **LS-2.1 Database.** One Dexie (IndexedDB) database named `pg-pages`, opened once per tab. Code outside `src/data/` never touches Dexie directly.
- **LS-2.2 Tables (schema version 1).**

| Table | Key | Row |
|---|---|---|
| `pages` | `id` | `{ id, page: PGPage, order: number, updatedAt: string }` |
| `settings` | `key` | `{ key, value }`. Keys: `activePageId`, `dayHours`, `galleryWall` |

  - `page` is stored whole, as the plain JSON the domain already uses (all dates are ISO strings, see `types.ts`). No `Date` objects, class instances, or functions are stored.
  - `order` keeps "Other PG Pages" order without rewriting every page when one changes.
  - `updatedAt` is the ISO instant of the last save of that page (LS-8.1).
- **LS-2.3 Schema versions and migrations.** Each change to the stored shape bumps the Dexie schema version and adds a migration. Migrations that reshape `PGPage` data are pure functions in `src/domain/` (or `src/data/migrations/`) with unit tests, so old saved data always loads in a newer build.
  - The data format is tracked by the Dexie schema version only. `PGPage.version` is not a format version: it is the user-facing page version shown as "Version {n}" in the header (brief 04, with "visit other versions" still a placeholder). It is saved as-is and migrations never change it. *(Resolves LS-OQ-4.)*
- **LS-2.4 Room to grow.** Later tables (stickers as blobs, a sync queue) are added as new schema versions; v1 does not create them.
- **LS-2.5 Ask the browser to keep the data.** On the first successful save, the app calls `navigator.storage.persist()`, but only in browsers that decide without asking the user (Chromium browsers and Safari). In Firefox, which shows a permission prompt, the app does not call it, so no prompt ever appears. The result is not shown to the user. Without persistence the browser may evict the data under heavy storage pressure, which is rare. *(Resolves LS-OQ-3.)*
- **LS-2.6 Encryption.** Local data is not encrypted by the app; it relies on the device's disk encryption, as most web apps do. LP-11.1 is met by HTTPS in transit and by Supabase's encryption at rest once sync lands. *(Resolves LS-OQ-1.)*

---

## 3. Loading

- **LS-3.1 Load before showing the page.** On start, the app reads all pages and settings from storage before rendering the PG Page. While it reads, the page area shows a short loading state (no flash of demo data that then changes). Target: under 200 ms for a typical user on a mid-range phone.
- **LS-3.2 First visit.** If the `pages` table is empty, the app creates the demo page (today's `createMockPage()`), gives it a fresh UUID page id, saves it as the user's first page, and shows it. It is a normal page from then on: editable, renamable, and kept across reloads. Demo content is never re-added once any page exists.
- **LS-3.3 Page order.** Pages load in `order`. Ties (should not happen) fall back to `id`.
- **LS-3.4 Last-shown page.** The app shows the saved `activePageId`. If it is missing or names a page that no longer exists, it shows the first page.
- **LS-3.5 Daily reset after load.** Right after loading, the app runs the daily reset check (LP-5.3) on every page with the current time, so a page left closed overnight opens already reset. The result is saved (LS-1.2).
- **LS-3.6 Unreadable page.** If one stored page fails validation or migration, the app skips it, keeps the rest, and logs the error. The bad row stays in storage untouched (nothing is overwritten or deleted) so it can be recovered later. If every page fails, the app behaves as LS-6.2.

---

## 4. Saving

- **LS-4.1 Save after changes settle.** After a change, the store waits **500 ms** without further changes, then saves. Rapid changes (typing a page name, checking several items) become one write.
- **LS-4.2 Only what changed.** Only pages whose object changed since the last save are written. The store's reducers already keep unchanged pages by reference (`updateActivePage`), so "changed" is a reference check, not a deep compare.
- **LS-4.3 One transaction per save.** All pages and settings written in one save go in a single IndexedDB transaction, so a crash never leaves half of a save on disk.
- **LS-4.4 Save before leaving.** When the tab is hidden (`visibilitychange` → hidden) or closing (`pagehide`), any waiting save runs immediately instead of waiting out LS-4.1.
- **LS-4.5 The UI never waits.** Saving runs in the background. Actions update the screen at once, as today; a slow or failed save never blocks input.
- **LS-4.6 Page created.** Creating a page (LP-2.2) saves the new page with `order` = current highest + 1, and saves `activePageId`.

---

## 5. Settings

- **LS-5.1 Day sheet hours.** The range set with the hour arrows (LP-3.7) is saved in `settings.dayHours` as `{ startHour, endHour }` and restored on load. Per browser, not per page. A `showFullDay: true` left by the old "Show 24 hours" checkbox is read as 0–24 until `dayHours` is saved.
- **LS-5.2 Gallery wall.** `settings.galleryWall` holds `{ week, adIds }`: the rotation week (LS-5.3) and the ad id in each wall slot, in slot order.
  - On load, if `week` is the current week and every id is still in the ad pool, the wall shows those ads.
  - If the week has changed, the saved wall is discarded and a new wall is picked (this is the weekly rotation, LP-8.5).
  - If some ids are no longer in the pool, only those slots are refilled from the pool, avoiding ads already on the wall.
  - "Change ad" (LP-8.2) saves the updated wall.
- **LS-5.3 Rotation week.** The week runs Monday 00:00 to Monday 00:00 in the browser's time zone, identified as an ISO week string (`2026-W49`). A server-set rotation may replace this once ads come from a backend. *(Resolves LS-OQ-2.)*

---

## 6. Failures

- **LS-6.1 Save failed.** If a write fails (quota exceeded, storage blocked), the app keeps working in memory and shows a non-blocking notice: *"Changes couldn't be saved on this device."* The next change retries the save. The notice clears after a save succeeds. Errors are logged.
- **LS-6.2 Storage unavailable.** If IndexedDB can't be opened at all (some private-browsing modes, disabled storage), the app starts from the demo page in memory and shows the same notice persistently. Nothing crashes.
- **LS-6.3 Never lose data on a bad load.** The app never writes over stored data it failed to read (LS-3.6). A failed load is not the same as "first visit" (LS-3.2).

---

## 7. Accounts, tabs and devices

- **LS-7.1 One store per browser.** Local data does not depend on who is signed in. Signing in or out (LP-2.5) does not clear, hide, or switch local pages. How local pages get attached to a Supabase account on first sign-in is decided in the sync spec.
- **LS-7.2 Several tabs.** When one tab saves, it tells other open tabs (a `BroadcastChannel` named `pg-pages`). Each other tab reloads the changed pages and settings from storage, keeps its own shown page, and keeps any open task window as it is. If both tabs change the same page, the later save wins (the same last-write-wins rule as sync, LS-8.1).
- **LS-7.3 One device only.** Data stays in this browser. Another browser or device starts fresh until sync exists.

---

## 8. Ready for Supabase sync

Nothing here syncs; these keep the later sync work from needing a data migration.

- **LS-8.1 `updatedAt` per page.** Every saved page row carries `updatedAt` (LS-2.2), which the brief's last-write-wins sync uses.
- **LS-8.2 UUIDs for new things.** New pages already get `crypto.randomUUID()`; new pages from the demo seed do too (LS-3.2). Item ids inside a page only need to be unique within that page.
- **LS-8.3 Behind an interface.** The store talks to storage only through a `PageRepository` interface (like `AuthProvider` in `src/features/auth/types.ts`), so a Supabase-backed or syncing repository can replace or wrap the Dexie one without changing the store or UI:

```ts
interface PageRepository {
  /** Pages in order, plus settings. Rejects only if storage can't be read at all. */
  load(): Promise<{ pages: StoredPage[]; settings: Partial<Settings> }>
  /** Writes these pages and settings in one transaction (LS-4.3). */
  save(change: { pages: StoredPage[]; settings: Partial<Settings> }): Promise<void>
  /** Fires when another tab saved (LS-7.2). Returns an unsubscribe function. */
  onExternalChange(listener: () => void): () => void
}
```

- **LS-8.4 Deleting pages later.** There is no "delete page" yet. When it is added, a deleted page is kept as a tombstone (`deletedAt`) rather than removed, so sync can pass the deletion on.

---

## 9. Code layout and testing

- **LS-9.1 Layers** (brief §7): `src/data/` holds the Dexie database and the `PageRepository` implementation; `src/domain/` keeps pure logic (validation, migrations, rotation week); `src/store/pgPageStore.ts` loads on start and saves on change; the UI only adds the loading state (LS-3.1) and the save notice (LS-6.1).
- **LS-9.2 Tests.**
  - Unit: migrations, page validation, rotation-week maths (including week boundaries and DST), wall restore/refill rules (LS-5.2).
  - Repository: Dexie adapter against `fake-indexeddb` (new dev dependency): round-trip, one-transaction saves, unreadable rows skipped and left in place.
  - Store: an in-memory `PageRepository` covers debounce (LS-4.1), changed-pages-only (LS-4.2), first-visit seeding (LS-3.2), daily reset after load (LS-3.5), save failure notice (LS-6.1).
  - E2E (once Playwright is set up): make a change, reload, see it.

---

## 10. Acceptance criteria

1. Check a task, rename the page, add a goal, reload: all three are still there.
2. Create a second page, switch to it, reload: the second page is shown and both pages are listed in order.
3. Add an hour with an hour arrow, reload: it is still shown.
4. Swap a gallery ad, reload: the swapped ad is still on the wall. Move the clock into next week, reload: a fresh wall.
5. First visit in a clean browser: the demo page appears; edit it, reload: the edit is kept and the demo content is not restored.
6. Close the tab within 500 ms of a change, reopen: the change is kept.
7. With storage blocked: the page works and shows the "couldn't be saved" notice.
8. Two tabs open: a change in one appears in the other without a manual reload.

---

## 11. Open questions

| ID | Question | Affects |
|---|---|---|
| ~~LS-OQ-1~~ | ~~Must local data be encrypted in the browser (LP-11.1)?~~ **Resolved:** no; device encryption locally, HTTPS and Supabase encryption at rest for sync. See LS-2.6. | LS-2 |
| ~~LS-OQ-2~~ | ~~When does the weekly ad rotation start?~~ **Resolved:** Monday 00:00 in the user's time zone. See LS-5.3. | LS-5.3, LP-8.5 |
| ~~LS-OQ-3~~ | ~~Prompt Firefox users for persistent storage?~~ **Resolved:** no; request it only where the browser decides silently. See LS-2.5. | LS-2.5 |
| ~~LS-OQ-4~~ | ~~What is `PGPage.version` for?~~ **Resolved:** the user-facing "Version {n}" in the header, not a data-format version. See LS-2.3. | LS-2.3 |
| ~~LS-OQ-5~~ | ~~Offer a way to clear local data or restart from the demo page?~~ **Resolved:** not yet. See LS-1.3. | LS-3.2 |
