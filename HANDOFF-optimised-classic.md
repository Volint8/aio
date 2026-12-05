# Handoff: replace Concept A with the Optimised Classic staff app

Repo: `Volint8/aio` (Apraizal). Start from the latest `main`:

```bash
git fetch origin main && git checkout -B claude/optimised-classic origin/main
```

## What happened and what you're doing

The staff (member) app was rebuilt to **Concept A · new layout** from the design artifact
**"Apraizal v3 — Staff app"** (slug `1b286382-c8c8-4c03-9285-7fab6138f1f2`). That was the wrong
concept. The owner wants the **Optimised classic** concept instead: canvas page
"Optimised classic", file **`project/ClassicApp.dc.html`** in that same artifact.

The Concept A boards are `Main`, `Tasks`, `TaskDetail`, `NewTask`, `Goals` and `Review`, plus the
`Desktop*.dc.html` files. **Ignore them.** `ClassicApp.dc.html` is the only source of truth for
layout, wording, styling and behaviour.

Your job:
1. Remove the Concept A design and any Concept A feature the Classic design doesn't have.
2. Build every Classic screen, for both phone and desktop, matching the design.
3. Keep the platform work that isn't tied to either concept (see "Keep").
4. Delete all code that ends up unused, then test everything.

## Rules (must follow)

- **Commit author and committer:** `Stephen Nyamali <stephen.nyamali@gmail.com>`. Set both, for example with `git -c user.name=... -c user.email=... commit`, or with `GIT_COMMITTER_*` / `--author`.
- **Commit messages:** no `Co-Authored-By`, no `Claude-Session` or other AI trailers, and no model names in commits or code.
- **No force-push and no history rewrites.** Make normal commits on top of main; don't revert with a reset.
- **Security:** this repo has had a worm twice (a `node init`-style loader planted in config files: `vite.config.*`, `eslint.config.*`, `postcss`/`tailwind` configs, `package.json` scripts, `.vscode/`).
  - Before you run anything, read `package.json` (client and server) and the config files.
  - Install with `npm install --ignore-scripts` only.
  - If you find anything suspicious, stop and report it.
- **Pushing:** push your branch, then push to main with `git push origin HEAD:main` once all checks pass. The owner wants it on main.
- Keep commits small and logical: one per screen or area, as in the existing history.

## Git history: what each commit did

Read them with `git show <sha>` and `git show --stat <sha>`. Oldest first:

| SHA | Commit | Concept A? | Action |
|---|---|---|---|
| `02d2727` | new staff app shell (sidebar, bottom tabs, `staff.css` tokens, `StaffApp`, `StaffLayout`, `StaffProvider`, `staffContext`, `routes.tsx`, `config.ts`, `icons.tsx`) | **Yes** | Replace the shell and look with Classic's. The data provider/context may be reused if it still fits. |
| `8e2dd26` | PWA: service worker, manifest, install prompt (`client/src/pwa/*`, `vite.config.ts`, `vercel.json`, `main.tsx`) | No | **Keep.** Classic has "Install Apraizal / Get the app" cards, so wire them to `pwa/install.ts`. |
| `f0b955f` | web push and Monday/Friday weekly prompts. Server: `push.service.ts`, `push.controller.ts`, `jobs/weeklyPrompts*`, `utils/time.utils*`, migration `20261205015654_push_and_weekly_prompts`, notification routes | No | **Keep** the whole server side. |
| `d85916e` | push: turning notifications on from the app, notification links (`pwa/push.ts`, `ServiceWorkerBridge.tsx`) | No | **Keep** the logic; restyle any UI to Classic. |
| `06f070b` | plan-your-week and mark-your-tasks screens (`PlanWeek.tsx`, `WrapUp.tsx`, `week.ts`), **logging work already done** (migration `20261205030000_task_completion`) | Screens yes, feature no | **Keep the features.** They are owner requirements. Logging work already done is a Classic feature: the "Logged after the fact" label and "I've already done this". Re-skin PlanWeek and WrapUp to Classic; push notifications open them. |
| `ceec04f` | Home screen (`pages/Home.tsx`, `homeModel*`, `useHomeData`, `useMyGoals*`, `QuickAdd`, `TaskCard`) | **Yes** | Replace with Classic's dashboard (`screen === 'dash'`). Reuse model code only where Classic shows the same data. |
| `fd22403` | server task rules: `parseEvidenceLink`, `uploadSingle` JSON upload errors, duplicate-task checks, a non-reviewer can't change an APPROVED task (403), `task.completion.test.ts` | No | **Keep.** These are correctness and security fixes. |
| `d03559f` | My tasks, task page, ··· quick actions, New task (`Tasks.tsx`, `TaskDetail.tsx`, `TaskForm.tsx`, `TaskMenu.tsx`, `taskActions*`, `taskDetailModel`, `taskApi`, `taskModel*`, `dialog.ts`, `useMediaQuery`) | **Yes** for the UI | Replace the UI with Classic's Task Tracker (`screen === 'track'`), task detail (`'task'`) and New task. **Keep the ··· quick-actions menu**, an owner requirement: keep the `taskActions.ts` logic and its tests and restyle the menu to Classic. Keep `taskApi`, `taskModel` and `taskDetailModel` helpers that are still used. |
| `b9383dd` | My goals (`Goals.tsx`, `goalsModel*`). Server: `goals.controller.ts` `?cycles=all`, `goals.logic*` | UI yes | Replace with Classic's **Objectives / My OKRs** (`screen === 'okrs'`). Keep server endpoints the new screen uses; remove the rest. |
| `3ee3568` | My review and self-review: `Review.tsx`, `SelfReview.tsx`, `reviewApi.ts`. Server: `SelfReview` model, migration `20261205090000_self_review`, `selfReview.controller/logic*`, `org.routes` self-review routes. Appraisals now count only APPROVED (verified) tasks (`appraisal-generation.service.ts`, `org.controller.ts` `generateAppraisal`) | UI yes | Classic **also has a self-review** (`screen === 'review'`, "Self-review · 2026", "Your rating", "Draft saved", "What did you achieve?"). Rebuild the UI to Classic; **keep the server API** if it fits (adjust the logic if Classic's fields differ). **Keep** "appraisals count only verified work" and "members only see PUBLISHED appraisal ratings"; both are owner decisions. |
| `2cd8252` | Profile & settings (`Settings.tsx`; `updateUser` added to `AuthContext`) | UI yes | Replace with Classic's **Account Settings** (`screen === 'settings'`: Profile, Password/Security, install card). Keep `updateUser`. Keep push and weekly-prompt and time-zone controls if Classic has a place for them; if not, ask the owner instead of dropping them, because they back the push feature. |
| `9c4edeb` | switched the staff app on for members: `STAFF_APP_LIVE = true` in `staff/config.ts`, and `MemberRedirect.tsx` around `/dashboard` in `App.tsx` | — | Keep members routed to the new app once the Classic screens are done; reuse or simplify this. |

Earlier commits (`d284885` and older) are unrelated to the staff app. Don't touch them. The
`security:` commits removed the worm, so never restore anything they deleted.

## Keep: owner requirements that survive the switch

1. PWA: installable, works offline, service worker.
2. Web push notifications and Monday plan / Friday wrap-up prompts, including the server job, the preferences endpoint and the time-zone handling.
3. Logging work already done ("I've already done this" / "Logged after the fact").
4. The ··· quick-actions menu on tasks (start, submit, withdraw, resume, not started, move to next week, hold, edit, duplicate, delete), with the existing permission rules. Members can delete only tasks they created; only admins restore tasks and remove evidence.
5. All server fixes from `fd22403` and the verified-only appraisal counting.
6. All existing **migrations**. They may already be applied in production. **Don't delete or edit a migration.** If a table is no longer needed, leave it, or add a new migration only if the owner agrees.

## Remove

- Every Concept A layout, component and style: the Concept A sidebar and bottom-tab shell and the Concept A sections of `staff.css`, unless Classic uses the same thing.
- Any Concept A-only feature the Classic file doesn't show. Check each against `ClassicApp.dc.html` before deleting. For example:
  - The Concept A task filters, tabs, chips and split list/detail, unless Classic has them. Classic's Task Tracker has groups (NEEDS ATTENTION / TODAY / THIS WEEK / LATER), tabs (All tasks / Active / Submitted / Verified) and filters (All priorities…), so build exactly what Classic shows.
  - Per-goal step wizard routes such as `/review/self?step=`, if Classic does it differently.
- **Unused code:** after the rebuild, grep every export in `client/src/staff/**` and the new server code. Delete files, functions, CSS classes, routes and tests nothing uses any more. Run `npx tsc -b` and `npm run lint` to catch leftovers. Remove `pages/Placeholder.tsx` if it is still there.
- Don't touch the admin and team-lead dashboard (`pages/DashboardPage.tsx`, `components/common/Layout.tsx`). Phase 6 (lead and admin screens) waits for new designs.

## Classic screens to build

The design has six screens, keyed by `screen === ...`:

- `dash`: Home ("Welcome, {firstName}!" / "Good morning"), Needs you, My Focus, My goals, Coming up, Thought for the week, Install Apraizal.
- `track`: Task Tracker / My tasks.
- `task`: task detail with Description, Details, Evidence, Activity and comments.
- `okrs`: Objectives 2026 / My OKRs / My goals.
- `review`: My review and Self-review · 2026.
- `settings`: Account Settings / Profile & settings.

Also build New task, both as a sheet and on desktop: "What needs doing?", "Which goal does it move?", "Key result it moves", "Supported by (optional)", "More details · notes, helpers, files", "Templates:", "Write it for me" / "Fill in the form for me".
- **If an AI action has no backend,** ask the owner before you build one.
- **Check both layouts:** build every screen for phone (390px) and desktop, as the design shows.
- **Fonts and colours:** use the design's fonts and colours (serif headings, mono labels) and its wording **exactly**.

## Data and how to test

- **API conventions:** the API is under `/api` (Express 5, Prisma 6, Postgres). Org-scoped routes look like `/orgs/:id/...`, and tasks are under `/tasks`.
- **Seed users** (local demo seed, password `Password123!`):
  - tolu: member
  - chinedu: team lead
  - admin: admin
  - ifeoma: member
  - amaka: member with no goals
  If you have no seed, create equivalent users.
- **Checks that must pass before pushing:**
  - client: `npm run lint`, `npx tsc -b`, `npm test` (vitest), `npm run build`
  - server: `npm test` (node:test with ts-node), `npx tsc --noEmit`
- **Browser check:** run Playwright (Chromium is preinstalled; don't run `playwright install`) on phone and desktop sizes for every screen and flow:
  - log in as a member and land on the staff app;
  - create, edit, duplicate and delete a task, and log work already done;
  - use every ··· action;
  - add evidence by link and by file;
  - submit for review;
  - check goals;
  - start, save, resume and send a self-review;
  - settings: profile, password, notifications, time zone and install;
  - plan-your-week and wrap-up;
  - check that nothing overflows sideways on phones;
  - log in as lead or admin and check you still land on `/dashboard`.
- **react-router 7 gotcha:** navigation renders a moment later, so wait for the new screen (`waitForFunction`) before asserting.

## Production notes (tell the owner at the end)

- The API needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, and `npx prisma migrate deploy` must be run.
- Report what you removed, what you kept and why, and anything you couldn't match to the design.
