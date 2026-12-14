# EQ Oracle 0.34.0 | December 14, 2026

The main branch is `eqo` in [DHokie88/eqo](https://github.com/DHokie88/eqo).
Use one permanent development checkout on aw and a Windows runtime checkout at the same commit.
The Windows launcher is `Open-Fork.cmd`. Generated data, profile data, test artifacts and retired
worktrees do not belong in source control.

## What changed

- **Spells.** Classic plus Kunark is the current browse scope. Select a later era to preview it
  or use the entire client catalog. Era assignment is catalog evidence, not proof of acquisition.
  Oracle keeps exact client IDs, SQLite captures, rank projections, modifiers and history.
- **Character planning.** The AA planner, leveling guide, race unlocks and reincarnation history
  work alongside the three-class loadout. The current cap is 55. Forecasts are estimates.
- **Questing.** The updated catalog has 919 quests. Travel steps and quest objectives open
  map markers. Epic progress and quest migration retain Oracle's version boundaries and backup.
  A real map requires map data. The navigation tests supply geometry in disposable installations.
- **Build.** Select Compare slots to see the highest individual score for each eligible slot
  beside the highest confirmed owned candidate. The comparisons use the chosen strategy and
  current filters. Items that fit multiple slots can appear more than once. These rows are
  independent comparisons. The set optimizer separately enforces distinct items and estimates
  non-stacking haste. A two-handed preview displaces the off-hand and undo restores it.
- **Motes.** Enter the available fragments, motes and spare copies. Compare currencies separately
  for spells and equipment. Counts are session inputs. The plan stops at +10, even where the
  spell viewer can project +11. No item, currency or game state is changed.
- **Loot and crafting.** Grouped loot column headings and the sort menu share one order. Click
  the active header again to reverse it. Inventory-only rows stay at the end. Starred recipes
  follow the character and server, and respect search and tradeskill filters.
- **Engine and UI.** Updated client-file diagnostics, current raid targets and timers, tiered
  crawl goals, resizable combat panels and item search. Large catalogs load on demand.
  The engine uses shared finished fights and bounded history. No speedup figure is claimed.

## Integration record

| Source and inspected revision | Decision |
| --- | --- |
| Oracle `439c1b7f` and interrupted integration `4c8d0cf4` | Resumed the branch, resolved the Dirge timer changes and preserved Oracle profiles, local AI, gear priorities, alerts, spell data and release identity. |
| Spell expansions `e8f9c77e` | All 25 implementation files matched the adapted change. Recorded ancestry and kept the newer package and release metadata. |
| Gear `49dc533e`, respawn `7d2b68da`, community and review branches | Already in mainline ancestry. Preserved the archived snapshots. Dependency bot branches were evaluated separately from product features. |
| [EQ Zera](https://github.com/Zeratfule/EQ-Zera) `3b4508ef` | Merged upstream main after `1.28.0`. The `v1.31.17` tag is `2074a41f`. The only later commit at review was website content. Kept Oracle's website, update policy, telemetry configuration, package identity and release notes. |
| [JMFlin](https://github.com/JMFlin/everquest-companion) `fa39f3b2` | Adapted the upgrade planner and tests, with session-only inputs. See NOTICE. |
| [Brian Montana](https://github.com/brianmontanaweb/everquest-companion) `ad6857f2` | Integrated the bidirectional header behavior with the existing grouped ledger. |
| [Community](https://github.com/Kaltinril/everquest-companion) `39c13df0` | Added recipe favorites to the existing crafting view. Retained the earlier [Community integrations](community-20261022-wave2.md), including the Bazaar and Sky workflows. |
| [Eye of Zomm](https://github.com/Maergoth/EQL-EOZ) `43b99dab` | Reviewed observed drops and per-NPC queries against existing Loot, Mobs and Zone Loot. Kept local evidence separate from catalog data. No automatic wiki submissions, screen capture or remote exporter. |
| [EQL Tools](https://github.com/sowoky/eqltools-companion) `dffe5d2a` | Extended the existing owned-item comparison. Avoided importing a different mana model into the configurable EQL estimates. See the [prior analysis](../research/eoz-eqltools-20261101.md). |

Additional repository discovery covered missoutlaw, daekinnr-hub, risadams, cadetmedia,
alathon and Runelaron/EQL-Catalyst. The review prioritized distinct desktop capabilities,
compatible source terms and local data ownership. Similar features, alternate hosting, automatic
uploads and unverified mechanics were excluded. This was a manual comparison. Codeweaver's
initial reports were partial, so Git history, source and tests were checked directly.

## Reproducing the checks

Use Node and Rust versions compatible with the repository lockfiles. Run `npm ci --ignore-scripts`
and `npm run deps:electron` on Windows. Use an interactive desktop for Electron checks.

```sh
npm run check:release -- v0.34.0
npm run check:quests
npm run check:rust-factoring
npm run typecheck
npm run lint
(cd engine && cargo fmt --all -- --check && cargo test --workspace --locked)
npm run build:engine
npm run build
npm test
npm run test:startup
npm run test:e2e -- --serial oracle-motes crafting.e2e loadouts.e2e loot-sort combat-layout quest-guide travel.e2e
```

Build before starting the unit suite because it checks the emitted source maps.
Startup and desktop checks use disposable profiles and fixture copies. Release packaging,
installer signing, publishing and deployment are separate operations.
