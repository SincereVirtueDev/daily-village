# Changelog

## Unreleased

- Verify Finish quota and official result expirations when Devvit reports either a Unix timestamp or the remaining seconds. Keep score validation, retry safety and the per-minute quota in effect.

- Match the height of the board and toolkit when they sit side by side. Align the board actions and toolkit feedback along their lower edge.

- Align the score breakdown, star goals and result metrics across viewport sizes. Clarify that the deletion action applies to Daily Village progress.

- Confirm official finishes when Redis returns an incomplete acknowledgement. Check the retained result, private summary and expirations before reporting success. Keep the fixed-minute quota and first result on retries.

- Add an English/Vietnamese header countdown to 00:00 UTC. Load the next daily challenge without a page reload once the server confirms the date.
- Keep active practice, unfinished drafts and pending saves safe during rollover. Resume after an offline boundary and retry failed day checks.
- Keep the countdown and retry schedule on time if the device clock moves backwards. Show the device streak against the server date from the first successful load.
- Cover the current UTC day before confirming progress deletion, even if a previous-day transaction completed during rollover. Add regression cases for crossing midnight before and after queueing.
- Pin the patched glob 14.0.6 in the Devvit dependency tree and adapt the affected dot-object CLI command. Keep Devvit 0.15.6 and verify both npm advisory reports after a clean install.
- Verify all five built-client audio signals and emit dependency license notices in the client and server builds.
- Prepare the English submission packet with the recorded app, community and post links. Track remaining playtest observations against private Devvit v0.0.6.

## 1.0.1 — Local release candidate (2026-12-02)

- Require explicit successful acknowledgements from the sharing and account progress erasure endpoints. Keep privacy state unknown after a malformed response and make retry available.
- Independently verify legal solver and star witnesses over 365 UTC dates. Cover full EN/VI player journeys and modal keyboard focus in Chromium.
- Patch the development CLI WebSocket dependency to ws 8.23.0, test local WebSocket compatibility and default the development target to the existing subreddit.
- Drain intercepted browser requests before closing session test fixtures. Check package and build reproducibility and reconcile every release requirement.
- Local candidate only. Hosted Reddit, Redis, privacy and judge-access acceptance remain open. See the final report.

### Centered responsive button labels — 2026-12-02

- Center action labels independently of decorative arrows and allow button text to wrap within available width.
- Center tool artwork, names and costs in consistent vertical rows on mobile and desktop; retain the measured mobile grid/dock sizing.
- Scale primary typography and match launcher action widths to the viewport, preserving short inline-post fit.
- Add actual glyph/target geometry regressions in source and production builds. See docs/VALIDATION.md for results and limitations.

### Responsive layout audit — 2026-12-02

- Align progress values when translated labels wrap; keep narrow mobile tool costs on one line and rows equal.
- Let tablet toolkit headings and the rules action wrap as complete controls rather than compressing the heading.
- Keep the full mobile grid above the dock using the available viewport height, preserve 44px plot targets in tested layouts, and use normal tool flow below 560px height.
- Align the rules action with the guide content and preserve its bottom inset. Add source/production geometry regressions, deterministic older browser fixtures and reproducible local screenshots. Actual results are in docs/VALIDATION.md.

### Dialog layout and light/dark appearance — 2026-12-01

- Fix floating close controls and inconsistent Home action alignment; use bounded, keyboard-accessible dialog headers.
- Follow Reddit/system appearance with optional device-local Light/Dark selection across game, launcher and policy; handle live changes and unavailable storage.
- Enforce CSS layer order so Vite shared-chunk ordering cannot restore fixed light colors in production. Preserve the game/Redis/build configuration.
- Add source/built theme, dialog geometry, preserved gameplay, storage, keyboard and sampled contrast regressions; see actual results in docs/VALIDATION.md.

### Interface and rules refinement — 2026-12-01

- Add an illustrated bilingual building guide with explicit edge adjacency, water/path rules, costs, goal readiness and first-result finality.
- Keep mobile placement feedback beside the toolkit; Find problem focuses an unresolved plot, and the dock adapts to translated content height and short landscape viewports.
- Replace ambiguous star-threshold text with tier cards, a live rating preview and the higher-point-score alternative; explain historical coincident targets without changing saved rules.
- Refine onboarding, completion focus and practice/daily wording while preserving gameplay, Redis and Devvit integrations. Actual validation/deployment evidence is in docs/VALIDATION.md and docs/PLAYTEST-RESULTS.md.

### Local acceptance recheck — 2026-12-01

- Bind public-sharing consent to the displayed UTC date; stale/missing dates and midnight body rollover return 409.
- Fix a date-dependent concurrency fixture while preserving two distinct legal boards and first-result assertions.
- Patch only CLI isomorphic-git to 1.38.8 for newly reported advisories; retain SDK/build identity and verify clean-install CI.
- Record remaining strict-submission, star-balance, retention and actual Reddit/judge-access gaps; correct stale deployment instructions.

### Local compliance follow-up — 2026-11-30

- Preserve the existing default post entry while opening gameplay in official user-initiated expanded mode.
- Add a non-scrolling countryside launch screen and bilingual policy/support access before game API requests.
- Suspend sound when hidden and resume only after another player action.
- Add local browser coverage and an evidence-based hackathon release checklist; Reddit verification remains pending.

## 1.0.0 — Competition Edition (local candidate, 2026-11-30)

- Preserve the daily-village app, existing post entry, moderator creation action, Devvit Vite/CJS pipeline, daily puzzle generator, scoring and legacy result format.
- Add versioned, expiring private official progress, a 30-day calendar, personal best, rolling account streak and achievement collection.
- Add explicit per-result sharing consent, daily/weekly rankings with tied ranks and random village labels, personal rank, community totals and milestones. Default visibility remains private.
- Coordinate first-result, progress and expiry writes; use per-player claim keys, idempotent retries and revision checks to coordinate deletion and sharing. Add bounded request bodies, a request deadline and an opt-in cooldown.
- Add reachable solver-backed star benchmarks, practice difficulty filtering, resume drafts, interactive onboarding, clear building rules and score breakdown.
- Refine original Vietnamese countryside SVG assets, connected path geometry, placement previews, sound/achievement cues, reduced motion and small-text contrast.
- Add English/Vietnamese Home, Progress, Community and Settings dialogs, offline/error states and separate account/device deletion.
- Patch CLI transitive isomorphic-git/tmp dependencies with scoped overrides while preserving Devvit 0.15.6; add compatibility tests and a supported-Node startup guard.
- Extend local rule, concurrency, privacy, HTTP, Chromium and isolated bundle regression coverage. No upload, installation, publication or Devpost submission was performed for this candidate.

The CLI's Reddit upload version is independent of this product version. Real Reddit/Redis checks, owner approval and the release checklist are still required. Optional advanced boards/buildings and music are deferred.
