# Daily Village — Competition Edition

## Inspiration

A tiled roof, a patch of rice and bamboo beside a home: Daily Village turns the Vietnamese countryside into a small daily puzzle about making limited space feel like a community.

## What it does

Each UTC day gives everyone the same five-by-five village. Houses need connected paths, rice needs water, and bamboo rewards thoughtful neighbors. A limited budget makes every placement matter. Players can experiment with unlimited undo, use the interactive building guide and finish when satisfied with their village.

Reachable solver-backed star targets encourage improvement without a speed bonus. Private account progress includes a 30-day calendar, personal best, rolling daily streak and achievement collection. Practice revisits earlier dated puzzles, while separate drafts let players return to unfinished boards on their device.

Community participation is optional. Players can share a score under a random village name, compare daily and weekly ranks and contribute to village milestones. Spoiler-free copy text keeps the solution out of comments. English and Vietnamese interfaces, original dimensional SVG artwork, reduced motion, keyboard controls and quiet optional sound effects make the experience welcoming.

## How we built it

Daily Village uses Devvit Web, Reddit Interactive Posts and installation-scoped Devvit Redis. The server reconstructs the UTC puzzle and calculates scores, stars and achievements; browser-supplied scores and identities are ignored. A moderator menu action creates a custom game post. Versioned summaries expire within 30 days, sharing defaults private, and deletion removes retained progress and public contributions. Local CI covers daily solvability, concurrency, privacy, browser gameplay and the bundled CommonJS server.

## Updates during the submission period

This is an existing app with substantial local updates recorded on November 30, 2026: bilingual competition screens and community controls (`cfa237a`), connected paths and strategic placement feedback (`a469ac6`), privacy/concurrency hardening (`fd87baf`) and the 1.0.0 candidate (`410f645`). A subsequent compliance update adds a compact launch screen, official user-initiated expanded mode and pre-game privacy/support access. The December 8 update installed product 1.0.1 as Devvit v0.0.10 with the improved layout and Finish confirmation repair. The owner verified saving and reopening a result on Reddit on December 9. The owner confirmed on November 30 that the project has not won a previous Reddit hackathon, all members meet eligibility requirements, and code/asset rights are held.

## What remains before submission

This is a draft for product 1.0.1. Guest and native mobile access, two-account behavior, Redis expiry, legacy retention and player timing need further verification. A recording is optional. The casual leaderboard does not offer gameplay prizes. Progress deletion removes scores/history but keeps a minimal participation marker until 00:00 UTC to prevent re-entry; full identifying-data erasure uses a separate privacy workflow. Optional advanced boards/buildings and music are deferred. Confirm judge access to the app and post before using the links in the submission, and obtain owner approval before submitting.
