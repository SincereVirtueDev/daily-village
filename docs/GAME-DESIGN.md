# Daily Village Competition Edition design

## Core daily loop

One 5×5 countryside puzzle is shared by UTC date. The player selects a building, places it, watches resources/objectives/points change, improves adjacency and finishes once satisfied. Undo/reset and erasing remain available until submission; the first retained official result is fixed. Two-to-five-minute sessions are a design target, not a measured result.

The existing engine chooses among eight authored terrain arrangements, transformations and three goal sets. Weekday resource pressure gives more room Monday/Tuesday, medium resources Wednesday–Friday, and tight weekends. UI labels Easy, Normal and Hard map to these existing tiers. Practice filters select actual recent dated configurations without modifying the official map. The generator was not changed in this Competition Edition completion pass.

## Buildings and strategic choices

Houses cost 2, need connected roads and score 6 plus 2 for every orthogonal bamboo neighbor. Fields cost 2, need pond/well water and score 5. Bamboo costs 1, needs an adjacent house and scores 3. Paths cost 1 to extend connectivity; wells cost 2 to extend water. These support buildings have no direct points, so players trade usable positions against limited resources. Fixed lotus ponds and rocks shape each layout. The live breakdown exposes base points and adjacency, and placing one bamboo between two homes earns a distinct achievement.

Paths visually connect to adjacent roads. Invalid construction remains editable and explains its unmet requirement. A final village needs all three building goals, no unresolved building rules, unchanged terrain and a legal budget. Server validation reconstructs the UTC puzzle, rather than accepting a browser score or puzzle definition.

The shared `applyMove` validates coordinates, immutable terrain, type and resulting budget, then uses canonical `evaluate`. Preview and actual construction use that same operation. Replacement refunds the previous building before charging the new one; erasure refunds all resources. No-op moves/reset do not add history. Undo and real resets restore exact prior boards until finishing; undo history is session-only. Drafts preserve dated boards by daily/practice mode, including repairable rule issues. Completed records additionally require a matching canonical score and supported historical rating version before they can be displayed/reused.

## Solver, stars and balance

The deterministic bounded witness solver places houses by original paths, fields by ponds or at most one added well, and bamboo by houses. A null result is not proof that the unrestricted game is impossible. Existing 365-day and ten-year configuration tests remain. Historical rating-version-1 star targets add a finite two-pass, score-improving swap search from the witness: two stars use the initial witness's score; three use the improved reachable score. Every completed board earns at least one star, and tests validate legal three-star witnesses for 365 dates. A December 1 audit found coincident two-/three-star targets on 215 of the 365 dates of 2026; those dates have no separate two-star score interval. This is a known reward-balance limitation, not a successful three-distinct-tier validation. These are reachable benchmarks, not optimal scores or a measured difficulty model.

Targets are visible before submission; no speed bonus disadvantages mobile users. Daily rankings compare the same puzzle. Weekly rankings sum opted-in daily scores from Monday 00:00 UTC. Same scores share competition ranks (1, 1, 3); random village labels order tied display rows without changing rank. The shipped solver permits automation; the casual leaderboard has no gameplay prizes.

## Progress and community

Home offers play, practice and rules. Interactive guidance responds to first selection/placement. Results show stars, achievements and spoiler-free text. My village displays official calendar, best score, a rolling account streak and collected board achievements for 30 days. The older device-local streak is separate and may include practice. Community combines daily/weekly rankings, personal rank and shared milestones at 5, 10, 25 and 50 visible completions. There is no fabricated engagement or automatic commenting.

Scores stay private by default. A player shares each daily result explicitly using a random village name; opting out removes that result from community totals. Deleting account progress removes contributions while retaining only the disclosed participation marker until the next 00:00 UTC, preventing same-day re-entry. Verified full identifying-data erasure uses the separate moderator procedure. Drafts, sound, language and manual reduced motion are local preferences. See SECURITY.md for retention, migration and platform limits.

## Scope and remaining validation

The implemented core remains 5×5 with five placeable building types. Optional 6×6 boards, markets, separate ordinary trees, placeable lotus ponds and music are deferred to preserve the installed daily rules. Independent player timing/balance, audio, screen-reader, fluent Vietnamese review and actual Reddit desktop/mobile testing remain required. A reference image was not supplied; the current original art cannot be claimed to exactly match it.

## Rating version 2 — new dates from 2026-12-02

The new rating solver finds three complete boards with strictly increasing `(village points, neighbor links)` pairs. Neighbor links count orthogonal pairs between houses, rice fields and bamboo, once per edge. More points always take priority; links distinguish equally scored villages and encourage a compact countryside. Leaderboard scoring and the deterministic puzzle engine are unchanged. Internally, points*64 + links preserves this ordering because a 5×5 grid has only 40 edges. UI explains both measures before submission.

The bounded search uses original-road houses and at most one well, stops at three distinct witnesses or 20,000 candidate boards, and never invents a threshold. Tests verify actual one-, two- and three-star witnesses for 365 forthcoming dates and all 540 distinct configurations sampled over 100 years. The probe saw at most 243 candidates; that is local observation, not a mobile latency guarantee or optimality proof.

The December 2 gameplay repair preserves all issued generation/rating outputs and makes the cache configuration-specific and immutable. The next 365 dates contain 280 terrain/goal/budget configurations and 60 terrain layouts, with no consecutive identical configurations. Tight budgets equal minimum goal cost, Balanced adds one resource and Generous adds two: Hard cannot fund support construction beyond minimum goals, while Easy can trade its extra resources for a well or paths. These are measurable constraints, not independently validated difficulty labels. Human timing/balance review remains open; no blind budget or score retuning was applied.

Daily sessions use the server's captured UTC date. Bodies received over midnight are rejected; already-validated in-flight writes may commit for their original date only. Reload opens the new day. See [actual gameplay validation](VALIDATION.md) for the explicit boundary tests, corruption handling and remaining server/privacy gates.

Historical dates use rating version 1. Existing saved records without version metadata are treated as version 1, even on a newer date. New saves persist a server-selected rating version; browser claims are ignored. Legacy stored fields are not rewritten, and a client opening an older official result uses its recorded version.

## Explain the rules where decisions happen

The toolkit now includes illustrated building rules and immediate feedback. Only ready buildings advance goal counters. Find problem points to the first unmet condition; a highlighted placement can be repaired with adjacent construction or reversed. A four-edge diagram excludes diagonals; the guide explicitly explains that fields cannot relay water and houses cannot relay paths. Completion remains a deliberate player action after every requirement is met.

Star cards show a live completed-board preview and the higher-score alternative for rating v2. Historical coincident version-1 targets are disclosed rather than shown as two distinct rewards. No scoring or dated rating rule was changed by the UI refinement. Details and test limits are in UI-UX.md.
