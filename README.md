# EQ Oracle (EQO)

A Windows desktop companion for **EverQuest Legends**. It reads the log file the game already
writes and turns it into live views: a DPS meter, floating overlays, Plane of Sky quest tracking,
loot and item knowledge, XP/AA progress, raid-target history, buff timers, and sound alerts.

EQ Oracle reads your log and client spell data without changing the live log, reading game memory
or automating gameplay. Installing optional maps or UI files is a separate user action.

**Current desktop baseline** · [EQ Oracle 0.34.0 and EQ Zera 1.31.17](docs/upgrades/2026-12-integration.md).
The integration record covers Classic and Kunark spell filters, three-class planning, travel,
quest progress, gear comparisons, recipe favorites and the mote calculator.

## Origin

EQ Oracle (EQO) is a development fork of EQ Zera / [everquest-companion](https://github.com/jmoyers/everquest-companion)
("EQ Legends Companion") by Josh Moyers. The original app is still
published and still works for the game: get it from its
[releases page](https://github.com/jmoyers/everquest-companion/releases/latest). The upstream
README is preserved as [`README.upstream.md`](README.upstream.md); the upstream architecture
guide is [`AGENTS.md`](AGENTS.md) and is still the best map of the code.

## What changed in the fork

- **Renamed** to EQ Oracle (EQO).
- **Spells below Leveling.** Browse exact client IDs and ranks, compare unmodified damage and
  healing, and inspect captured versions and field changes in History. Oracle checks all three
  spell files on startup, detected client launches, installation changes, and manual request.
  SQLite and compressed source history stay under the existing profile's `spells/` directory.
- **Character spell estimates.** Switch between Client values, Show mine, and Emulate for measured
  mote upgrades and qualifying worn damage/healing focus. Preview exact ranks and real focus
  effects, inspect partial coverage and roll ranges, and retain the unchanged client baseline.
  See [the modifier model](docs/plans/eq-oracle-spell-modifiers.md) for supported inputs and exclusions.
  History begins at the first captured baseline and is retained indefinitely. See
  [`docs/plans/eq-oracle-spells.md`](docs/plans/eq-oracle-spells.md).
- **The Z Engine.** The Rust log engine (`engine/`) is the fork's own line of development now: the
  process is `zengine.exe`, its cost on a real log is measured by `npm run engine:baseline` and
  recorded under `docs/zengine/`, and the program of work is in `docs/zengine/README.md`.
- **Auto-update is disabled for Oracle.** There is no Oracle release feed yet. The upstream
  EQ Zera feed is disabled so it cannot replace this fork. Existing signing checks remain in
  place for when an Oracle release channel is configured. The inherited release workflow is
  dormant until Oracle publishing, signing and updater metadata are configured together.
- **Gold EQO crest.** `npm run gen:icon` packages `build/icon-source.png` into the desktop,
  taskbar, tray, installer, site and share-page icon assets.
- **Telemetry and feedback are dark.** No endpoint is compiled in
  (`src/main/telemetry/net.ts`, `src/main/feedback/net.ts`). Nothing leaves your machine
  except the same third-party lookups upstream made: eqlwiki.com (items/mobs/images),
  the community sound-pack registry, and the on-demand Kokoro voice model download. The
  Patch Notes tab also reads the public patch notes on www.everquestlegends.com once per launch
  (a plain GET carrying nothing about you; Preferences turns it off).
- Upstream CI workflows are parked in `.github/workflows-upstream-disabled/`; the fork's own
  are `.github/workflows/ci.yml` and `release.yml` (tag-driven, signed builds).
- Settings still live in `%AppData%\everquest-companion\` so an existing install's data is
  picked up unchanged.

## Comparing weapons

Open **Gear → Weapons**. The list starts with the highest damage-to-delay ratio and
keeps your current search, Slots, Weapon type, Classes, era, and ownership filters.
For example, choose **Two-handed** in Weapon type to compare only those weapons.
Click a column header to sort by handedness, weapon type, damage, delay, damage
bonus, backstab, range, haste, or the listed combat proc. Turn Weapons off to return to your regular Gear
layout and sort. Handedness, Weapon type, and Proc are also available in **Columns**.

**Ratio** divides the displayed damage by attack delay. With **Use owned stats** on,
it uses the highest inventory tier for an owned weapon and the simulation for other
weapons. The ratio is a basic comparison and excludes procs, damage bonus, haste,
and off-hand effects. A missing damage or delay leaves the ratio blank. Weapon type
and handedness use the catalog's stated skill. Bows and throwing weapons appear as
**Ranged**, and unknown skills leave those columns blank.

## Gear stat sources

In **Gear**, a check mark identifies a base value cross-checked against Ruby. A tilde
identifies an upgrade estimate. Hover a number for its source, or hover the row
for the item and equipped comparison. Unmarked base stats come from EQLWiki.
**Use owned stats** estimates scalable values at the start of the highest tier in
your inventory export. A verified attack delay stays verified when the damage
changes with the tier. See the [initial Ruby cross-check](docs/research/eqo-gear-data-20261121.md)
for the reviewed items and source links.

## Building

See [`SETUP.md`](SETUP.md). After pulling `eqo`, build from the Windows checkout
that your shortcut uses. `Open-Fork.cmd` loads that checkout's `out/` directory.
Run `npm run build` and `npm run test:startup`, then reopen the app to load the new
build. Feature plans are in [`ROADMAP.md`](ROADMAP.md).

## License

Functional Source License 1.1 with MIT future license (FSL-1.1-MIT). See [`LICENSE`](LICENSE)
and [`NOTICE`](NOTICE). In short: use, modify, and share it freely for any non-commercial
purpose; do not sell it or offer it as a paid service until the MIT conversion date.
Copyright (c) 2026 Josh Moyers (original work). Copyright (c) 2026 Jack Thomas and contributors (EQ Oracle additions, under the same license). See [`NOTICE`](NOTICE).
