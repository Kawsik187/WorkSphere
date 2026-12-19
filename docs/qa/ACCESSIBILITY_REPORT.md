# WorkSphere — Accessibility Report

**Audit Date:** 2026-12-16  
**Reference:** WCAG 2.2 AA (assessment reference; automated checks do not establish full WCAG compliance).

## 1. Automated & Keyboard Verification

- **Axe-core (`@axe-core/playwright` 4.14.1, tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`):**
  - `e2e/accessibility.spec.js`: **0 violations** on `/login` and `/register` at `360×800` with `reducedMotion: 'reduce'`, verified keyboard `Tab` focus progression and `opacity: 1`.
  - `e2e/workspace-review.spec.js`: **0 violations** across all 16 workspace owner pages at `360×800`, plus `Control+K` search modal open and `Escape` close focus handling.
- **Keyboard Kanban Reordering:** `Alt+Up` / `Alt+Down` verified in `e2e/delivery.spec.js`.

## 2. Remaining Accessibility Limitations

- Automated axe-core checks cover `/login`, `/register`, and empty/lightweight owner workspace states; populated dialogs, employee/manager views, and screen-reader (NVDA/JAWS/VoiceOver) manual testing were not performed (`NOT TESTED`).
