# Validation

Product 1.0.1 was built and tested locally before the v0.0.10 Reddit upgrade. The source snapshot preserves the tested application code and lockfile.

| Check | Recorded result |
| --- | --- |
| Focused backend regression | 62 passed. Before the Finish repair, the new test using the observed quota reply shape and relative expiry reproduced HTTP 503. |
| Node test suite | 130 passed, including 365 deterministic daily solvability checks, objective and score validation, immutable retries, UTC rollover, concurrency and leaderboard privacy. |
| Playwright Chromium | 133 passed across source and production previews. |
| Devvit build | TypeScript and Vite passed. All four configuration and bundle checks passed, including isolated CommonJS startup. |
| Reddit | The install was confirmed, and the owner later confirmed Finish and score reload on the live post. |

Run the local pipeline with `npm ci`, `npx playwright install chromium` and `npm run ci` on Node.js 24.18.0. Backend tests use in-memory Redis and synthetic identities. The [Reddit playtest](PLAYTEST-RESULTS.md) records the separate platform evidence and remaining limits.
