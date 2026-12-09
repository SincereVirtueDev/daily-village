# Daily Village — Competition Edition

Daily Village is a free daily puzzle inspired by the Vietnamese countryside. Everyone starts with the same 5×5 village each UTC day. Connect tiled-roof houses to paths, water rice fields and plant bamboo near houses. Work within a small resource budget, meet three goals and see how many stars your village earns. The game is designed for short, untimed sessions and supports English and Vietnamese.

An independent project built with Devvit Web and Reddit Interactive Posts for Reddit’s Game of the Day Hackathon 2026. [Official hackathon rules](https://redditgameofday2026.devpost.com/rules)

## Play on Reddit

| Link | Where it takes you |
| --- | --- |
| [Play Daily Village](https://www.reddit.com/r/daily_village_dev/comments/1y91lhw/daily_village_build_todays_village/) | The existing Interactive Post |
| [Demo community](https://www.reddit.com/r/daily_village_dev/) | r/daily_village_dev |
| [Devvit app listing](https://developers.reddit.com/apps/daily-village) | The daily-village app |

Open the post and select **Play daily village** to expand the game. Start with **Home → Play daily village**, or choose **Explore practice** to replay a recent date. Guest play uses practice mode. Sign in with Reddit to save an official result, build an account streak or join the rankings. **Privacy, terms & support** is available on the first screen.

**Demo build.** Product 1.0.1 is installed as Devvit v0.0.10. The owner confirmed Finish and score reload on the existing Reddit post on December 9, 2026. The app version has private Devvit visibility. Reddit last reported two members and Public visibility for the test community on December 7. Our guest browser reached Reddit’s network security screen before the post rendered. Judge access and native mobile play remain open. [Installation and playtest record](docs/PLAYTEST-RESULTS.md#december-8-finish-update)

## How to play

1. **Read the goals.** The board shows your targets for houses, rice fields and bamboo, along with your remaining resources.
2. **Choose a building.** Select a tool and tap an empty plot. Shared edges count for adjacency. Use a keyboard to move between plots with the arrow keys and place with Enter or Space.
3. **Adjust your layout.** Fixed terrain includes ponds, rocks and the starting road. **Building rules** shows examples. **Find problem** takes you to a plot that needs attention. **Erase** refunds all resources for that tile. **Undo** and **Reset** let you try another layout before finishing.
4. **Finish your village.** All goals must be met and every building must work. Review your points and star targets, then select **Finish village**. **Copy result** copies spoiler-free text with the date and score for sharing.

| Tool | Cost | Placement rule and points |
| --- | ---: | --- |
| House | 2 | Touch a path connected to the starting road. Each ready house earns 6 points plus 2 for each adjacent bamboo. |
| Rice field | 2 | Touch a pond or well directly. Each irrigated field earns 5 points. |
| Bamboo | 1 | Touch a house. Each ready bamboo earns 3 points and can contribute to the house bonus. |
| Well | 2 | Waters rice fields that share an edge with it. |
| Path | 1 | Extends the connected road network when joined to the starting road or another connected path. |

A finished village earns one to three stars. The game shows reachable targets and previews your rating before you submit. For puzzles dated December 2, 2026 or later, points determine the rating first. Equal scores can earn different star ratings based on how many pairs of houses, rice fields or bamboo share an edge. Rankings use points alone. Older puzzles and saved results keep their original rating rules.

## Explore your village

- **Daily challenge.** The UTC date determines the terrain, goals and resource budget. At 00:00 UTC the countdown reaches zero and the client checks for the next puzzle. Monday and Tuesday have the most spare resources. Weekend budgets are tighter.
- **Practice and drafts.** Replay dates from the last 30 UTC days and filter by resource tier. Drafts are stored on the current device. Undo history lasts for the editing session.
- **My village.** See your official calendar, personal best, daily streak and achievements over the last 30 UTC days. Select a calendar date to practice it.
- **Community.** Opt in to share a completed daily result under a generated village name. Compare daily and weekly scores, see your rank and contribute to community milestones. Equal scores share a rank and the lists show up to 20 results.
- **Language and settings.** Use the header language button to switch between English and Vietnamese. In **Settings**, follow the system theme or choose light or dark, and adjust sound and motion. Sound starts off and the app respects the system reduced-motion preference.

## What changed during the hackathon

Daily Village is an existing project. During the submission window, the project added bilingual competition screens, community controls, connected path placement and clearer building previews. The later updates introduced a live UTC countdown, safer confirmation of saved results and an aligned board, toolkit and scoring layout. The original local milestones are `cfa237a`, `a469ac6`, `6cf316f`, `ff80e54`, `6508b74` and `344f0dd`. [Changelog](CHANGELOG.md)

This repository contains the competition source snapshot from local checkpoint 4607d95. The application code, assets, dependency lockfile and tests match that checkpoint.

## Privacy and fairness

The Devvit server rebuilds the daily puzzle and calculates official points and stars from the submitted board. The first official result is kept on retries. Practice uses device storage. Official progress uses installation-scoped Devvit Redis.

Sharing is off by default. Opting in publishes a generated village name and score. Opting out removes that date’s ranking entry and community contribution. Official boards are configured to expire within 72 hours of the puzzle day’s start, and private summaries within 30 UTC days. Actual hosted expiry and older stored data still need review.

**Delete Daily Village progress** in the game footer and **Delete account progress** in Settings remove retained official boards, scores and public contributions. Minimal coordination data stays until the next 00:00 UTC reset. If you already submitted that day, a participation marker also stays until reset. **Clear this device** clears local drafts and preferences. Use **Message the mods** in the demo community for bug reports or a full data erasure request. Include the UTC puzzle date, device and error message. [Privacy operations](docs/PRIVACY-OPERATIONS.md)

## Local development

Use Node.js **24.18.0 or newer**. The repository pins Node 24.18.0 in `.nvmrc`.

```sh
nvm install
nvm use
npm ci
npx playwright install chromium
npm run ci
npm run preview
```

Open [the local preview](http://127.0.0.1:4173) for practice. Use `/launch.html` to preview the first screen and `/policy.html` to view the policy. To exercise signed-in behavior locally, stop the preview and start it with `MOCK_REDDIT_USER=1 npm run preview`. This mode uses a simulated account and in-memory Redis.

The installed candidate passed **130 Node tests, 133 Chromium cases and four Devvit checks**, plus TypeScript and the production build. The suite verifies solvability and reachable rating levels across 365 deterministic puzzle dates. Local results cover the puzzle rules and simulated account flows. Hosted launch, Redis behavior and first-time player timing remain open. [Validation details](docs/VALIDATION.md)

## Reddit deployment

Devvit Web, CLI and `@devvit/start` are pinned to 0.15.6. The Vite build produces the client in `dist/client` and the bundled CommonJS server in `dist/server/index.cjs`. The `default` post entry shows the launch screen. Its Play button opens the `game` entry, and the policy link opens the `policy` entry.

After the app owner approves an update, authenticate and upload the existing app.

```sh
npx devvit login
npm run build
npm run upload
```

Install the version printed by the upload command. This example selects the verified demo version, 0.0.10.

```sh
npx devvit install r/daily_village_dev daily-village@0.0.10
npx devvit list installs r/daily_village_dev
```

A moderator can select **Create Daily Village** from the subreddit menu to create and open a game post. **Daily Village data tools** provides bounded retention audits and verified erasure tools for moderators. Use the existing demo post for judging. [Deployment and playtest guide](docs/DEVVIT-DEPLOYMENT.md) · [Moderator data tools](docs/PRIVACY-OPERATIONS.md)

## Project materials

- [Submission materials and 55-second demo script](docs/SUBMISSION.md)
- [Original artwork and dependency notices](docs/ASSET-LICENSES.md)
- [BSD 3-Clause license](LICENSE)
