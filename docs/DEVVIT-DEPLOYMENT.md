# Devvit deployment

Daily Village uses the existing Devvit app `daily-village` and the demo community `r/daily_village_dev`. SDK and CLI are pinned at 0.15.6. Vite outputs WebView files to `dist/client` and CommonJS to `dist/server/index.cjs`. The moderator menu action **Create Daily Village** opens a new game post. For the demo, use the existing post in the [playtest record](PLAYTEST-RESULTS.md).

On Node 24.18.0, install dependencies and verify the application locally.

```sh
npm ci
npx playwright install chromium
npm run ci
npm run preview
```

On the standalone preview, guest play works without Reddit or Redis. Start the preview with `MOCK_REDDIT_USER=1 npm run preview` to test simulated official results. On Reddit, official results use Devvit Redis.

Once the existing app owner approves an update, authenticate, upload, then install the version assigned by Devvit. The install command below shows the recorded v0.0.10 deployment.

```sh
npm run login
npm run upload
npx devvit install r/daily_village_dev daily-village@0.0.10
npx devvit list installs r/daily_village_dev
```

After launch, verify Finish and reload on the existing post. Test guest launch, native mobile, two-account isolation and hosted expiry separately. Follow the [moderator privacy procedures](PRIVACY-OPERATIONS.md) before any data operation. App Directory review and contest submission require separate approval.

[Official Devvit CLI documentation](https://developers.reddit.com/docs/guides/tools/devvit_cli)
