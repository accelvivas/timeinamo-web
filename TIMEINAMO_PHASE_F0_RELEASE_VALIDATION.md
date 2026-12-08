# TimeInamo Web — Phase F0 Release Validation & Staging Preparation

**Date:** 2026-12-08  
**Repository:** `timeinamo-web`  
**Current Branch:** `main` (`25b4ae7`, tracking `origin/main` → `https://github.com/accelvivas/timeinamo-web.git`)  
**Scope:** Nondestructive release preparation, staging strategy, production-preview HTTP checks, and manual verification checklist. **No commit, push, or deployment has been executed.**

---

## 1. Current Git Status

- **Active branch:** `main` (head commit `25b4ae7`)
- **Configured remote:** `origin` → `https://github.com/accelvivas/timeinamo-web.git`
- **`.gitignore` hygiene:** Verified ignores `node_modules`, `dist`, `.DS_Store`, `*.local`, `*.log`, `.vite`.
- **Sensitive-file scan:** Zero `.env` files, zero secrets/API keys, zero local database files, and zero personal attendance dumps in the working tree.
- **Working tree summary:** 16 modified/deleted tracked files and 9 untracked files (plus this report).

---

## 2. Files Prepared for Release (Commit Plan — Not Yet Committed)

All pending changes are clean, scoped, and ready to be committed on a staging branch (`release/timeinamo-web-v1`) once authorized:

- **Modified / Deleted Tracked Files (16):**
  - `index.html`, `vite.config.ts`, `package-lock.json`
  - `src/app/App.tsx`, `src/app/router.tsx`
  - `src/components/PageHeader.tsx`, `src/components/settings/PrivacyLockSection.tsx`
  - `src/pages/DashboardPage.tsx`, `src/pages/SettingsPage.tsx`
  - `src/services/backupService.ts`, `src/services/settingsService.ts`
  - `src/styles/global.css`, `src/styles/tokens.css`
  - `src/types/domain.ts`, `src/utils/backupSchema.ts`, `src/utils/profileAvatar.ts`
  - Deleted unused legacy dialogs: `src/components/attendance/ManualAttendanceDeleteDialog.tsx`, `src/components/journal/JournalDeleteDialog.tsx`
- **New Untracked Files (10):**
  - `public/_headers`, `public/theme-init.js`
  - `src/app/ThemeProvider.tsx`, `src/app/themeContext.ts`, `src/utils/theme.ts`
  - `src/components/settings/AppearanceSection.tsx`, `src/components/settings/ProfilePhotoManager.tsx`, `src/components/ui/ProfileAvatar.tsx`
  - `TIMEINAMO_PRE_DEPLOYMENT_AUDIT.md`, `TIMEINAMO_PHASE_F0_RELEASE_VALIDATION.md`

---

## 3. Existing Deployment Configuration

Confirmed against `package.json`, `vite.config.ts`, `public/_headers`, and `dist/`:
- **Framework preset:** React (Vite)
- **Build command:** `npm run build` (`tsc -b && vite build`)
- **Output directory:** `dist`
- **Production branch:** `main`
- **Static response headers:** `public/_headers` → copied to `dist/_headers` (strict `script-src 'self'` CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `no-cache` on `/sw.js` & `/manifest.webmanifest`, `immutable` 1-year cache on `/assets/*`).
- **SPA deep-link routing:** No `404.html` or conflicting `_redirects` exists in `dist/`, enabling Cloudflare Pages native SPA fallback to `index.html` without intercepting `/sw.js`, `/theme-init.js`, or `/assets/*`.
- **Environment variables / Backend:** None required.

---

## 4. Staging Deployment Strategy

To keep untested changes out of production (`main`):
1. **Create staging release branch locally** (after explicit approval):
   ```powershell
   git checkout -b release/timeinamo-web-v1
   ```
2. **Stage and commit release changes** on `release/timeinamo-web-v1` (leave `main` at its current commit until staging passes).
3. **Cloudflare Pages preview safety considerations:**
   - **Initial production deployment warning:** Creating a Cloudflare Pages project connected to GitHub automatically triggers an initial deployment of the selected Production branch (`main`). Because `main` does not yet contain the new branch commits, `main` remains isolated while pushing `release/timeinamo-web-v1` generates an isolated Preview URL (`https://release-timeinamo-web-v1.<project>.pages.dev`).
   - **Preview access caution:** Preview URLs on `*.pages.dev` are **publicly reachable by default** even when the GitHub repository is private. Either enable **Cloudflare Access** on preview deployments or use **strictly synthetic test data** (never real personal/employer data) during preview QA.
   - **Branch deployment controls:** In Cloudflare Pages → Settings → Builds & deployments → Branch deployments, enable preview deployments for `release/timeinamo-web-v1` (or All non-production branches).

---

## 5. Production-Like Browser & Preview HTTP Test Results

### Executed in This Environment (`vite preview` against `dist/` on `127.0.0.1:4173`)
All routes and PWA/static assets returned **HTTP 200** with expected MIME types:
- `/` → `200 text/html` (`1031 bytes`)
- `/attendance` → `200 text/html` (`1031 bytes`)
- `/journal` → `200 text/html` (`1031 bytes`)
- `/progress` → `200 text/html` (`1031 bytes`)
- `/reports` → `200 text/html` (`1031 bytes`)
- `/settings` → `200 text/html` (`1031 bytes`)
- `/manifest.webmanifest` → `200 application/manifest+json` (`464 bytes`)
- `/sw.js` → `200 text/javascript` (`3873 bytes`)
- `/theme-init.js` → `200 text/javascript` (`742 bytes`)
- `/_headers` → present in `dist/` (`606 bytes`)

### Pending Live Browser Checks (Playwright/Headless Browser Not Installed)
- Interactive click-through of Onboarding, Dashboard, Profile Picture upload/crop/remove, Calendar, Journal, Progress, Reports, Settings, and App Lock.
- DevTools Console inspection on Cloudflare Pages preview for **0 runtime errors** and **0 CSP violations** under `dist/_headers`.

---

## 6. PWA / Offline Test Results

- **Automated Artifact Verification (PASS):** `dist/sw.js` precaches **49 entries (`3409.97 KiB`)** including `index.html`, `theme-init.js`, all lazy route chunks, CSS, fonts, and icons; `dist/manifest.webmanifest` is valid JSON with `96×96` and `432×432` (`any` + `maskable`) icons.
- **Manual Staging Verification (PENDING — Requires Real Browser / Installed PWA):**
  1. Load preview URL online, confirm Service Worker reaches `activated` in DevTools → Application → Service Workers.
  2. Enable **Offline** in DevTools → Network, hard-reload `/`, and navigate across `/attendance`, `/journal`, `/progress`, `/reports`, `/settings`.
  3. Perform Time In, Start/End Break, Time Out, create/edit Journal entry, toggle Light/Dark Mode, and generate a report while offline.
  4. Close browser completely, reopen offline, and verify saved records persist.

---

## 7. Attendance Persistence Test Results

- **Isolated Logic Verification (PASS):** Verified in prior audit (`audit_attendance_integrity.mts`): multi-session days, year-boundary overnight (`2026-12-31 → 2027-01-01`), leap year (`2028-02-29`), paid vs. unpaid breaks (no double deduction), unfinished-session exclusion, and CSV/XLSX/PDF parity. Verified `usePersistentElapsedClock.ts` derives elapsed time from persisted `timeIn` without per-second IndexedDB writes.
- **Live Browser Close/Reopen Recovery (PENDING — Execute in Isolated Incognito/Test Profile):**
  1. Start Time In at a recorded clock time; close the browser tab/window completely for ≥2 minutes.
  2. Reopen the app; verify original `timeIn` is preserved, no duplicate session exists, elapsed duration reflects wall-clock difference, and Time Out confirmation saves accurate credited hours.
  3. Repeat with an active break and with two open tabs simultaneously to confirm multi-tab lock behavior.

---

## 8. Backup & Restore Test Results

- **Schema & Security Verification (PASS):** Validated `backupSchema.ts` against v7 fields (`journalCategories`, `journalTemplates`, `scheduleExceptions`, `avatarDataUrl`, `themePreference`), legacy v6 backups, prototype-pollution rejection (`__proto__`), duplicate-active-session rejection, and PIN-hash exclusion on export.
- **Live Isolated Restore Test (PENDING):**
  1. In a clean test browser profile, create synthetic profile + avatar + Dark Mode + live & manual attendance + journal entry + category/template.
  2. Export JSON backup; verify file downloads cleanly.
  3. Attempt to import a deliberately corrupted JSON file and confirm existing data is untouched.
  4. Clear site storage in the test profile, restore the valid backup, and verify all totals, avatar, theme, journal entries, and source labels match exactly.

---

## 9. Appearance & DTR Print Results

- **Static & Unit Verification (PASS):** Verified `theme.ts` normalization/resolution, `public/theme-init.js` pre-paint script, zero stray hardcoded colors in `global.css`, and `@media print` Light Mode token overrides.
- **Visual & Print Verification (PENDING):**
  1. Switch between Light, Dark, and System Default in Settings and via the Header quick toggle; refresh in Dark Mode and confirm zero white startup flash.
  2. While in **Dark Mode**, open Reports → DTR Preview → Print (`Ctrl+P`) and Save as PDF; verify white-paper background, dark readable text, and intact signature lines.

---

## 10. Lighthouse Results

- **Status:** **PENDING (Not Executed)** — `lighthouse` CLI is not installed in this environment (`Get-Command lighthouse` returned no executable).
- **Manual Execution Instructions (Run Against Cloudflare Pages Preview URL):**
  1. Open the preview URL in a fresh **Chrome Incognito** window (so extensions do not skew metrics).
  2. Open DevTools → **Lighthouse** → Mode: `Navigation`, Device: `Mobile`, Categories: `Performance`, `Accessibility`, `Best Practices`.
  3. Record: Performance score, Accessibility score, Best Practices score, **LCP** (target ≤ 2.5s), **CLS** (target ≤ 0.1), and inspect **INP** (target ≤ 200ms) during route switches and theme toggles.

---

## 11. Manual Device Test Matrix (All Pending Physical/Browser Execution)

| Platform | Responsive Layout | Navigation & Deep Links | Light / Dark Theme | Attendance & Close/Reopen Recovery | Offline PWA Support | Profile & Avatar Persistence | PWA Install Behavior | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Windows Chrome | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Not Tested** |
| Windows Edge | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Not Tested** |
| Android Chrome | Pending | Pending | Pending | Pending | Pending | Pending | N/A | **Not Tested** |
| Android Installed PWA | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Not Tested** |
| iPhone Safari | Pending | Pending | Pending | Pending | Pending | Pending | N/A | **Not Tested** |
| iPhone Home Screen Web App | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **Not Tested** |

---

## 12. Remaining Vulnerabilities

- **Production runtime (`npm audit --omit=dev`):** **0 vulnerabilities.**
- **Dev/build toolchain (`npm audit`):** **0 critical, 0 high, 3 moderate** in `workbox-build → glob → minimatch` (build-time only; never bundled into `dist/`; accepted low operational risk until upstream `vite-plugin-pwa` updates).

---

## 13. Release Blockers

- **Code / Security / Build Blockers:** **None.**
- **Verification / Operational Gates Blocking Immediate Production Promotion:**
  1. Uncommitted working tree changes on `main`.
  2. Staging preview smoke tests (CSP console check, offline PWA reload, close/reopen attendance recovery, isolated backup restore, Dark Mode DTR print, Lighthouse, and target device matrix) not yet executed in real browsers.

---

## 14. Final Readiness Decision

### **STAGING VERIFICATION REQUIRED**

TimeInamo Web is technically clean, verified at the build/type/lint/unit/HTTP-preview layers, and ready to be committed to `release/timeinamo-web-v1` for Cloudflare Pages **staging preview verification**, but must complete the live browser, offline PWA, and device checks above before merging into `main` for public production release.

---

## 15. Exact Next Steps to Deploy Safely (Awaiting Your Approval)

1. **Approve & create the staging branch + commit:**
   ```powershell
   git checkout -b release/timeinamo-web-v1
   git status
   git add .
   git commit -m "feat: finalize Phase D, profile avatar, dark mode, and Phase E production hardening"
   git push -u origin release/timeinamo-web-v1
   ```
2. **Connect Cloudflare Pages** (`Build command: npm run build`, `Output directory: dist`, `Production branch: main`) and open the **Preview URL** for `release/timeinamo-web-v1`.
3. **Execute the Manual Staging Checklist** (Sections 5–11) using **synthetic test data only**.
4. **Promote to Production** only after all required checks pass:
   ```powershell
   git checkout main
   git merge --ff-only release/timeinamo-web-v1
   git push origin main
   ```
