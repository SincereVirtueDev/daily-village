# Privacy and retention operations

Prepared locally on December 1, 2026. No live audit, expiry change or erasure has been executed. Obtain owner approval before uploading this update or operating on the existing installation. This procedure is an operational aid, not a claim of Reddit/legal approval.

## Two different deletion requests

**Delete account progress** in game Settings immediately removes retained scores, boards/history and public contributions. As selected by the owner, a minimal account-linked participation marker remains until the next 00:00 UTC; official re-entry is blocked and practice remains available. The confirmation describes this before deletion.

**Full identifying-data erasure** is handled through Message the mods in `r/daily_village_dev`. Verify the requester controls the target account before using the moderator tool; do not accept an arbitrary supplied account ID as proof. A verified full request also removes participation markers. It can therefore reset daily eligibility; this administrative privacy exception is separate from ordinary progress deletion. Never report full erasure after only clicking the progress button.

No supported deleted-account trigger is configured. A missing user lookup alone is insufficient evidence: the installed SDK can also return no user for a suspended account. Review account-deletion expectations with Reddit before public release. Do not silently purge records based on that lookup.

## Moderator tool

After an approved upload, open the subreddit moderator menu **Daily Village data tools**. Both menu and form endpoints independently verify the current context user is a moderator through the Reddit API. Form input cannot grant moderator status. The lookup uses a username transiently to check membership; it is not stored, logged or returned to players.

Choose a start UTC date and one to seven dates ending no later than today. Repeat ranges as needed; one batch is **not** a whole-installation audit or full historical erasure.

| Mode | Confirmation | Effect |
| --- | --- | --- |
| Audit only (default) | None | Read hash counts and expiration timestamps only. Toast reports aggregate counts, no account IDs, scores or boards. No writes. |
| Erase one verified account | `ERASE t2_accountid` matching the verified target | Remove that account's fields from legacy results, summaries and participation for the selected dates; remove matching claims/cooldown/current-previous-minute request counters and change only that account’s deletion-coordination revision, which remains until the next 00:00 UTC. Other accounts/dates remain untouched. Maximum seven dates / 23 queued commands. |
| Repair absent/excessive expiry | `EXPIRE YYYY-MM-DD N` matching the selected range | Set or shorten hash expiry to the documented cutoff; never extend a currently shorter expiry. This affects every account in each selected hash. Old records may disappear immediately after the operation. Obtain specific approval for this destructive retention correction. |

Expiry repair targets legacy day + 3 days (the maximum normal 48-hour retention window from a last-day write), summary day + 30 days with a safety margin, and participation day + 1 day. Each hash is rechecked under WATCH before repair; conflicts stop with a retry message. Some earlier hashes may already have been repaired when a later conflict occurs. Repeat the read-only audit before retrying. SDK relative expiry rounding/network latency requires a real-platform check.

## Operator checklist

1. Record the actual installed build and approved scope. Start with Audit only on the known current 30-day window, in batches of seven. Check historical dates going back to the first deployment if older no-TTL versions existed. Devvit does not provide a global key scan; use known day-based key names and deployment history. Do not claim unknown historical keys were inspected.
2. For a verified erasure, cover all retained dates and any historical dates known to contain legacy data. Confirm an account has no fields/claims in every relevant selected range and verify that its `dv:v3:deletion-revision:USER` coordination marker has expired after 00:00 UTC through an approved private inspection; the aggregate audit intentionally cannot prove per-account absence. Do not log tokens, boards or identity-bearing Redis output in public issue trackers.
3. Run concurrent finish/visibility checks on consenting test accounts. Confirm pending writes get 409 after erasure, other accounts remain intact, retry is safe, and transactions finish within Devvit's five-second limit. A request that starts after full erasure can create new data; coordinate with the requester and do not claim a permanent exclusion.
4. Record only scope, aggregate completion status and necessary restricted support evidence. Mark a request complete only after all known relevant ranges and browser-side deletion instructions have been addressed. Device storage must be cleared on the player's devices; the server cannot erase browser storage remotely.
5. For retention repair, review each approved range, run the typed confirmation, re-audit actual expiry timestamps and check data disappearance at the deadline. The local double does not expire records or prove production persistence/atomicity.

Install/upgrade triggers only initialize non-personal schema metadata using SET NX. They never migrate/delete existing records or automatically create posts. Moderator post creation remains an explicit separate action. Failed metadata initialization returns an error for retry; duplicate deliveries preserve the first value.

Primary references: [Redis API](https://developers.reddit.com/docs/capabilities/server/redis), [menu forms](https://developers.reddit.com/docs/capabilities/client/forms), [trigger delivery](https://developers.reddit.com/docs/capabilities/server/trigger-events). Live moderator/form behavior is not yet verified.

## Backend isolation correction — December 2

Self-service and verified moderator erasure now change only `dv:v3:deletion-revision:USER`, with an absolute expiry at the next UTC reset (at most 24 hours from the captured date). This minimal account-linked coordination marker contains a random token and cancels pending saves/visibility requests. It does not consume an unused official entry; the separate participation hash retains that existing purpose. Full erasure is not complete until this coordination marker has expired and all retained ranges have been checked. The menu response and bilingual policies disclose the residual marker. The old global revision remains read/watched for an older in-flight handler during upgrade, but new handlers never change it. No live migration or deletion ran.

A finish/visibility transaction validated before midnight may commit its already-queued operations for its original date. A retry or a transaction not yet queued after the date changes is rejected, preventing an expired day-scoped revision from permitting resurrection. Hosted expiry/concurrency remain unverified.

December 7 local follow-up. Self-service progress erasure chooses the current UTC date on every attempt. If the date changes before queueing or before a successful transaction is acknowledged, the handler rechecks the bounded window for the current day before reporting success. Local Redis-double tests prove the new-day board and public entry are removed while the approved participation lock and the other player's record remain. Hosted timing and atomicity still require validation.

Finish-attempt counters use `dv:v3:finish-rate:MINUTE:USER`, with configured expiry at most 60 seconds from a write. Progress/range erasure deletes the current and previous minute counters; older keys depend on expiry. Verify any such retained metadata and the account revision before certifying full erasure. The aggregate day-hash audit does not inspect these account-specific keys and cannot certify their absence. Self-service erasure now queues at most 38 commands; the earlier 42-command figure is historical. All hosted expiry and execution timing still require approved validation.
