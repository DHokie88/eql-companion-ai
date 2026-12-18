// Oracle owns its release sequence. Keep imported EQ-Zera history in releaseNotes.ts
// so an upstream refresh cannot become Oracle's version or its unread-news stamp.
import { ORACLE_RELEASE_ARCHIVE } from './oracleReleaseArchive'
import {
  hasReleaseNote as hasNote,
  latestReleaseVersion as latestVersion,
  releaseNotesProblems as notesProblems,
  variantLastSeen as variantSeen,
  whatsNewState as newsState,
  type ReleaseNote,
  type WhatsNewVariant
} from './releaseNotes'

export { hasReportedEntry } from './releaseNotes'
export type { ReleaseEntry, ReleaseEntryKind, ReleaseNote, WhatsNewState, WhatsNewVariant } from './releaseNotes'

export const UPSTREAM_BASE = {
  project: 'EQ-Zera',
  version: '1.31.17',
  commit: '3b4508ef52e5cb257b253ca010bce345ed76ac48'
} as const

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  { version: '0.39.0', date: '2026-12-18', entries: [{ kind: 'new', text: 'Ask EQ Oracle can use your active character, inventory, combat, progression, and saved notes to help answer personal questions. Sources identify the information available and any gaps.' }] },
  { version: '0.38.0', date: '2026-12-17', entries: [{ kind: 'new', text: 'Organize the sidebar with collapsible sections and up to three favorite destinations. Find New tools in Preferences.' }] },
  { version: '0.37.0', date: '2026-12-16', entries: [{ kind: 'new', text: 'Compare bow and arrow combinations in Gear with Archery Compare. Pin one arrow across all bows or one bow across all arrows, see combined ratio with upgraded damage, and filter by your existing Gear filters.' }] },
  { version: '0.36.1', date: '2026-12-15', entries: [{ kind: 'fixed', text: 'Refresh the spell catalog and mob resist estimates using the latest EverQuest Legends spell file.' }] },
  { version: '0.36.0', date: '2026-12-15', entries: [{ kind: 'new', text: 'Compare damage per tick alongside total damage in the DoT spell columns.' }] },
  {
    version: '0.35.0', date: '2026-12-15',
    entries: [
      { kind: 'changed', text: 'Plan Kunark AA ranks with updated EQLWiki costs and level requirements. Undocumented effects remain unknown.' },
      { kind: 'new', text: 'Compare item class restrictions from EQLWiki and Ruby, including Beastlord and Berserker eligibility.' },
      { kind: 'new', text: 'Browse updated Kunark items, spell references and respawn estimates. Your own timers still take priority.' },
      { kind: 'new', text: 'Exchange compatible gear slots and set a personal score for combat skill bonuses. Best owned now respects the selected era.' },
      { kind: 'new', text: 'Choose Fight, Active or Both for outgoing source rows in Combat and the damage overlays. Active uses shared segment combat time.' },
      { kind: 'new', text: 'Test reduced INT and WIS returns above 200 in Build. See the observed resist count beside each estimate.' },
      { kind: 'changed', text: 'Count the two Monk robe routes once and use the observed penalty direction for Bracer of the Witless upgrades.' },
      { kind: 'fixed', text: 'Open working EQLWiki citations from Ask EQ Oracle. A crashed overlay retries once and closes if it fails again.' }
    ]
  },
  {
    version: '0.34.0', date: '2026-12-14',
    entries: [
      { kind: 'new', text: 'Browse spells through Classic and Kunark, preview later expansions, or search the full client catalog.' },
      { kind: 'new', text: 'Plan AA purchases and check reincarnation history and leveling estimates for your three classes.' },
      { kind: 'new', text: 'Follow Kunark routes, open quest objectives on the map and track epic quest steps.' },
      { kind: 'new', text: 'Plan spell and gear upgrades through +10 with your mote, fragment and spare item counts. Counts last for this session.' },
      { kind: 'new', text: 'Look up items, star recipes for each character and reverse grouped loot order from the column headings.' },
      { kind: 'new', text: 'Use Compare slots in Build to see the top item for each slot beside the best one in your inventory export.' },
      { kind: 'fixed', text: 'Gear previews now account for displaced off-hand stats and avoid counting haste twice.' },
      { kind: 'fixed', text: 'Dungeon crawl estimates can use measured goals for a specific difficulty, including Plane of Hate tier 4.' }
    ]
  },
  { version: '0.33.1', date: '2026-12-14', entries: [{ kind: 'fixed', text: 'The retired Discord refresh status uses its new EQ Oracle folder.' }] },
  { version: '0.33.0', date: '2026-12-08', entries: [{ kind: 'new', text: 'Choose a Level column in Spells to see and sort by the level for your selected classes.' }] },
  { version: '0.32.4', date: '2026-12-08', entries: [{ kind: 'fixed', text: 'Spell details stay in place while you scroll, including during routine catalog checks.', fromReport: true }] },
  { version: '0.32.3', date: '2026-12-08', entries: [{ kind: 'fixed', text: 'Spells refresh and spell resist details now read the latest EverQuest Legends spell files.', fromReport: true }] },
  { version: '0.32.2', date: '2026-12-04', entries: [{ kind: 'fixed', text: 'Ask EQ Oracle now connects to your local Qwen4 model and preserves your saved computer address.' }] },
  {
    version: '0.32.1',
    date: '2026-11-25',
    entries: [
      { kind: 'fixed', text: 'Reopening EQ Oracle from its desktop or taskbar shortcut or tray icon moves the window onto the monitor where your cursor is and raises it above a borderless-fullscreen game window.', fromReport: true }
    ]
  },
  {
    version: '0.32.0',
    date: '2026-11-25',
    entries: [
      { kind: 'fixed', text: 'Luclin hair and armour mount on their point bones. A map line that blocks the route refuses the /loc marker, and cleared mobs are marked on the list. Coverage notes stay drafts until confirmed, and name the categories still missing. Loot upload follows the sign-in on this machine. Fight search reads sealed log copies and leaves the live log unread. A generated Accuracy line does not scale.' }
    ]
  },
  {
    version: '0.31.0',
    date: '2026-11-25',
    entries: [
      { kind: 'fixed', text: 'Spell files other than spells_us.txt open on the reader. Listed Void and explicit Accuracy scale on the item. A route stops at a blocked cell. Luclin hair and armour hang on the point bones. Fight search reads sealed history and leaves the live log name alone. A stated tradeskill gates a recipe at its trivial.' }
    ]
  },
  {
    version: '0.30.0',
    date: '2026-11-25',
    entries: [
      { kind: 'new', text: 'New tools plans Alternate Advancement, race unlocks, reincarnation climbs, Best in slot, Void motes, spare, valet, pet valet, exalt sockets, spell loadouts, and the next mote. Combat panels resize, damage uses each row’s own time, and a respawn alert can speak early. Nektropos Castle, Lake Nerius, and the Undercrofts are in the zone list. Maps follow a logged /loc. Loot columns sort from their headers. Quest pages read Summary checklists and Starts In. Spell files fall back to spells_<suffix>.txt. Listed Void and explicit weapon Accuracy scale with tier.' }
    ]
  },
  {
    version: '0.29.0',
    date: '2026-11-21',
    entries: [
      { kind: 'new', text: 'Gear marks numbers cross-checked against Ruby and shows when it estimates upgraded stats. Hover a value to see its source.' },
      { kind: 'fixed', text: 'Corrected base armor class for Lustrous Russet Vambraces (13), Greaves (14), and Helm (14) using Ruby’s item records.' }
    ]
  },
  {
    version: '0.28.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Turn on Weapons in Gear to compare by damage divided by delay. Sort by ratio, damage, delay, handedness, weapon type, damage bonus, backstab, range, haste, or proc while keeping your existing filters. The ratio uses the stats shown for each item, including its owned or simulated tier.' }
    ]
  },
  {
    version: '0.27.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'With Use owned stats on, Gear shows each item’s owned tier or simulated tier beside its name. Hover the tier for details about partial progress.' },
      { kind: 'changed', text: 'Gear’s Slots menu is alphabetical, and the next-slot arrow follows the same order.' }
    ]
  },
  {
    version: '0.26.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Press Play on the Overview or in the tray to start EverQuest Legends. Opt into Luclin character models per race in Preferences, Game. Play puts them back when the launcher reverts them. This changes a game file Daybreak does not support, so it is off until you accept the risk.' },
      { kind: 'new', text: 'Patch Notes lists the EverQuest Legends developers’ patch and hotfix notes. They download on launch, stay readable offline, and a new note shows an unread badge. Turn the launch check off in Preferences, Patch notes.' },
      { kind: 'new', text: 'The Character tab can draw Kerra, with all ten skin tones, and the Half Dark Elf.' },
      { kind: 'new', text: 'Preferences can build an optional in-game UI skin on the game’s Modern layout. Type /loadskin EQZera 1 in game to switch. It is built on your PC from your own game files and is off until you build it.' },
      { kind: 'changed', text: 'Item, mob, quest and spell data includes the EQ Legends wiki through November 15, including Castle Nektropos, Lake Nerius and the Nektropos Undercrofts.' }
    ]
  },
  {
    version: '0.25.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Bazaar tracks offers from your trade chat. Browse asking prices and price history by item and tier, export quotes to CSV, and set watches for new matches. A very large history shows the newest rows.' },
      { kind: 'new', text: 'Follow starred Plane of Sky quests in an optional overlay. It updates even with the Sky tab closed and uses the same inventory, log, or combined counts as the tab.' },
      { kind: 'changed', text: 'The Combat dashboard and damage and healing overlays combine overlapping refreshes. They keep the last valid numbers visible while updating and clear them when the selected fight or character changes.' }
    ]
  },
  {
    version: '0.24.1',
    date: '2026-11-20',
    entries: [
      { kind: 'fixed', text: 'Character discovery skips malformed, missing, and unreadable log entries and keeps the most recent usable log.' },
      { kind: 'fixed', text: 'Inventory and achievements imports use the active character’s own exports. Gear and worn-focus previews clear stale data when switching characters.' }
    ]
  },
  {
    version: '0.24.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Respawn timers can auto-adjust from qualifying kill gaps when you enable the option for a watched mob. The wiki estimate is used while the timer is waiting for observations.' }
    ]
  },
  {
    version: '0.23.2',
    date: '2026-11-20',
    entries: [
      { kind: 'changed', text: 'Spells explains the base client description and the modeled amount after rank, including how area hits, rain waves, or ticks contribute to the total.', fromReport: true },
      { kind: 'changed', text: 'Recast is shown by default. Global recovery remains an optional column. The modeled rate explains the same-spell cycle and its assumptions.', fromReport: true }
    ]
  },
  {
    version: '0.23.1',
    date: '2026-11-20',
    entries: [
      { kind: 'changed', text: 'The Spells catalog uses captured client records without guessed era labels or era filters.', fromReport: true },
      { kind: 'fixed', text: 'Spell name is the only required column in Browse, Compare, Progression and History spell lists. Every other column can be shown or hidden.', fromReport: true }
    ]
  },
  {
    version: '0.23.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Spells History lists captured client updates by the time Oracle first saw them. Open an update to see added, changed and removed spells, filter by name or class, and view old and new field values.', fromReport: true },
      { kind: 'changed', text: 'Spell updates compare both captures with the same parser. Raw fields, layout changes and routine checks are available in expandable details.' }
    ]
  },
  {
    version: '0.22.2',
    date: '2026-11-20',
    entries: [
      { kind: 'changed', text: 'Class dropdowns list classes alphabetically by their displayed labels. In Spells, All, None, and My classes stay at the top.', fromReport: true }
    ]
  },
  {
    version: '0.22.1',
    date: '2026-11-20',
    entries: [
      { kind: 'fixed', text: "Spell descriptions convert stun times from milliseconds to seconds. Brusco's Bombastic Bellow now shows 8 seconds, Song of Highsun shows 1 second, and Denon's Bereavement shows 0.5 seconds.", fromReport: true }
    ]
  },
  {
    version: '0.22.0',
    date: '2026-11-20',
    entries: [
      { kind: 'new', text: 'Choose a column preset in Browse, Compare or Progression. Edit the Direct damage, Rain / area damage, Damage over time, Healing, Buffs, Debuffs and Utility presets in Preferences under Spell columns.', fromReport: true },
      { kind: 'new', text: 'Compare starts in Auto and picks the most common spell type in your selection. You can choose Damage, Healing, Buffs, Debuffs or Utility. Effect comparisons show base client effects and duration.', fromReport: true }
    ]
  },
  {
    version: '0.21.2',
    date: '2026-11-20',
    entries: [
      { kind: 'fixed', text: 'The Targets tooltip closes when you open the target menu.', fromReport: true },
      { kind: 'changed', text: 'Spells Browse has an optional Era column. Turn it on from Columns.', fromReport: true },
      { kind: 'fixed', text: 'Rain comparisons use the selected pack size for one enemy and for the whole pack. With two targets, a modeled rain hits one enemy twice and the pack four times.', fromReport: true },
      { kind: 'changed', text: 'Rain comparisons show the wave and hit limits. Target previews now support packs of up to 10 enemies. Compatible rain spells can also be recognized from client descriptions and landing messages.', fromReport: true },
      { kind: 'changed', text: 'Progression starts at your detected level. At level follows Min spell level, and Upcoming shows every level from Min through Max, inclusive.', fromReport: true },
      { kind: 'changed', text: 'Compare and Progression now offer the same optional spell columns as Browse. Each tab remembers its own choices.', fromReport: true }
    ]
  },
  {
    version: '0.21.1',
    date: '2026-11-19',
    entries: [
      { kind: 'new', text: 'Spells Browse has a global rank slider from I to X, a Use my ranks toggle, and a Current era filter with a Kunark preview. Open a spell to set its individual rank.' },
      { kind: 'fixed', text: 'Best in line keeps Ranger arrows separate from Wizard area spells when their client timer numbers match. Shared timer groups now require matching classes and compatible delivery.', fromReport: true },
      { kind: 'changed', text: 'Browse shows rank as text and keeps era in the toolbar. The chevron by a spell name expands its alternatives.', fromReport: true },
      { kind: 'fixed', text: 'Class/Level sorts numerically in both directions across the full result. Spell imports support the newer 190-column client records.', fromReport: true }
    ]
  },
  {
    version: '0.21.0',
    date: '2026-11-17',
    entries: [
      { kind: 'new', text: 'EQ Oracle checks for new wiki item data in the background at startup. It downloads only when the catalog changes. New data takes effect the next time Oracle opens.' }
    ]
  },
  {
    version: '0.20.1',
    date: '2026-11-17',
    entries: [
      { kind: 'new', text: 'Use Compare slots in Build to see the top item for each slot beside the best one in your inventory export.' },
      { kind: 'fixed', text: 'Gear previews and rankings use corrected upgrade math for attributes, resists, weight, Backstab and single-value Range. Elemental and bane damage stay separate from base weapon damage.' },
      { kind: 'changed', text: 'Gear shows the date of the active wiki update. Refresh the item catalog in Preferences → Wiki data, then restart to use the download.' }
    ]
  },
  {
    version: '0.20.0',
    date: '2026-11-17',
    entries: [
      { kind: 'new', text: 'The right arrow beside Gear’s Slots picker replaces the current selection with the next slot, so you can compare gear one slot at a time. It starts at Head when the picker is empty and wraps back to Head after Ammo.' }
    ]
  },
  {
    version: '0.19.0',
    date: '2026-11-17',
    entries: [
      { kind: 'new', text: 'Gear can show stats at the highest tier you own while continuing to simulate unowned items. Inventory exports do not include partial progress toward the next tier, so owned stats use the start of the recorded tier.' },
      { kind: 'changed', text: 'The Owned filter now shows wearable copies in your inventory export, rather than items only seen in your loot history. Current era, Owned and Use owned stats sit beside the upgrade simulation.' }
    ]
  },
  {
    version: '0.18.0',
    date: '2026-11-14',
    entries: [
      { kind: 'new', text: 'The XP overlay shows separate rates and counts for Fragments of Potential alongside motes.' }
    ]
  },
  {
    version: '0.17.0',
    date: '2026-11-01',
    entries: [
      { kind: 'new', text: 'Five saved loadouts connect Character, Build and Wishlist. Follow your confirmed live classes or select a different loadout to plan; save actual equipment separately from Build experiments.' },
      { kind: 'new', text: 'Configure five named build strategies with stat weights, candidate minimums and score caps. Each loadout remembers its chosen strategy and planned swaps; add missing upgrades to its wishlist.' },
      { kind: 'changed', text: 'Gear tabs now follow your workflow: Gear, Character, Build, Wishlist, Exaltations, Crafting.' }
    ]
  },
  {
    version: '0.16.0',
    date: '2026-11-01',
    entries: [
      { kind: 'new', text: 'Preferences can download a checksum-verified EQL Wiki item dataset. Restart Oracle to use it in item lookup and Gear; your existing quest, crafting and extra item records stay available.' },
      { kind: 'fixed', text: 'Wiki pages with ambiguous item names are held for identity review. Wiki expansion labels remain source claims rather than proof that an item is available in current EQL.' }
    ]
  },
  {
    version: '0.15.0',
    date: '2026-11-01',
    entries: [
      { kind: 'new', text: 'Watched timers can play a selected sound when they end or at a time you choose before expiry. Preview the sound and set its volume; Alerts master volume and mute still apply.' }
    ]
  },
  {
    version: '0.14.2',
    date: '2026-10-25',
    entries: [
      { kind: 'fixed', text: 'Coverage notes now group repeated warnings into short explanations. Historical channel-access notes are clearly separated from current access, alongside the limits for image-only prices and poll results.' }
    ]
  },
  {
    version: '0.14.1',
    date: '2026-10-25',
    entries: [
      { kind: 'changed', text: 'The game news tab is now called New in EQL to distinguish it from EQ Oracle’s own release notes.' }
    ]
  },
  {
    version: '0.14.0',
    date: '2026-10-25',
    entries: [
      { kind: 'changed', text: 'Highlights now focus on must-read rewards, major releases, unusual bonuses and useful community findings. Each explains what matters in plain language and links to the supporting posts instead of repeating the thread.' },
      { kind: 'new', text: 'EQ Oracle checks Discord in the background shortly after opening. Keep using other pages while it works; a completion notice and taskbar flash let you know when the refreshed data is ready. Check now starts another check when needed.' },
      { kind: 'fixed', text: 'Scheduled Discord checks at 7 a.m., 3 p.m. and 9 p.m. Eastern share an in-progress harvest instead of treating an overlapping check as a failure.' }
    ]
  },
  {
    version: '0.13.0',
    date: '2026-10-24',
    entries: [
      { kind: 'new', text: 'Discord references refresh at 7 a.m., 3 p.m. and 9 p.m. Eastern. What’s New and Ask EQ Oracle pick up completed refreshes automatically, without rebuilding or restarting.' },
      { kind: 'fixed', text: 'What’s New shows the last successful Discord check separately from the latest saved message, warns when updates are overdue, and keeps the last usable snapshot if a refresh cannot be loaded.' }
    ]
  },
  {
    version: '0.12.0',
    date: '2026-10-24',
    entries: [
      { kind: 'new', text: 'Choose a sound and volume for each watched timer in its Sound settings. Test sound previews your selection before saving; Alerts master volume and mute still apply.' }
    ]
  },
  {
    version: '0.11.1',
    date: '2026-10-24',
    entries: [
      { kind: 'fixed', text: 'Opening a timer’s Sound settings dismisses the mob hover card so it cannot cover the dialog.' }
    ]
  },
  {
    version: '0.11.0',
    date: '2026-10-24',
    entries: [
      { kind: 'new', text: 'Watched respawn timers can play a sound when the countdown ends or at a time you choose before it ends. Set Sound on a running timer and preview the ding before saving. Alerts keep working while you use another page or minimize the app.' }
    ]
  },
  {
    version: '0.10.0',
    date: '2026-10-22',
    entries: [
      { kind: 'new', text: 'What’s New brings saved EQL Discord patch notes, highlights, bug reports, class discussions, guides and guild events into the sidebar, with dates, filters and links to original posts.' },
      { kind: 'new', text: 'Ask EQ Oracle searches items, spells, quests, mobs, classes and Discord through one shared local AI connection. Answers include source excerpts and dates. The reference search remains usable when the model is offline; live character state is not included yet.' }
    ]
  },
  {
    version: '0.9.3',
    date: '2026-10-22',
    entries: [
      { kind: 'fixed', text: 'Best in line now uses the existing Companion replacement families and captured shared cooldown timers, including area damage and rain spells. The strongest choice follows your selected values, targets and modifiers; expand its alternatives to see the older spells. Counts and highlights follow the collapsed choices.', fromReport: true }
    ]
  },
  {
    version: '0.9.2',
    date: '2026-10-22',
    entries: [
      { kind: 'fixed', text: 'Ordinary four- and eight-target area damage spells, including Pillar of Fire, now show damage per mana in comparisons and efficiency rankings. Full-duration area damage and captured target caps are included.', fromReport: true }
    ]
  },
  {
    version: '0.9.1',
    date: '2026-10-21',
    entries: [
      { kind: 'changed', text: 'Gear uses tighter default widths, centered headers and short resist labels. Long class lists fit two compact lines; complete tank and caster groups use Tanks and Casters.', fromReport: true },
      { kind: 'changed', text: 'Haste, STR, STA, Fire and Cold priorities are optional in More stats.', fromReport: true }
    ]
  },
  {
    version: '0.9.0',
    date: '2026-10-21',
    entries: [
      { kind: 'changed', text: 'Gear preview and wish-list actions have their own compact icon column. Data columns use tighter, centered cells and sortable headers.', fromReport: true },
      { kind: 'new', text: 'Set priorities for individual stats and resists from Off to Top. Add Poison, Disease, CHA or AGI through More stats. Sort by Score for a weighted ranking or click any data column to sort it directly.', fromReport: true }
    ]
  },
  {
    version: '0.8.0',
    date: '2026-10-21',
    entries: [
      { kind: 'fixed', text: 'Gear gives item names more room and keeps stat columns compact.', fromReport: true },
      { kind: 'new', text: 'Drag Gear column dividers to resize them. Widths are remembered across tab changes and app restarts.', fromReport: true }
    ]
  },
  ...ORACLE_RELEASE_ARCHIVE
]

export function latestReleaseVersion(notes: readonly ReleaseNote[] = RELEASE_NOTES): string {
  return latestVersion(notes)
}

export function hasReleaseNote(version: string, notes: readonly ReleaseNote[] = RELEASE_NOTES): boolean {
  return hasNote(version, notes)
}

export function releaseNotesProblems(notes: readonly ReleaseNote[] = RELEASE_NOTES): string[] {
  return notesProblems(notes)
}

export function whatsNewState(lastSeen: string | null | undefined, notes: readonly ReleaseNote[] = RELEASE_NOTES) {
  return newsState(lastSeen, notes)
}

export function variantLastSeen(variant: WhatsNewVariant, notes: readonly ReleaseNote[] = RELEASE_NOTES): string | null {
  return variantSeen(variant, notes)
}

/** Existing upstream readers get Oracle's first upgrade once. Explicit null means
 * fresh/reset; preserve the legacy stamp and never compare it against Oracle versions. */
export function resolveOracleNotesSeen(oracle: unknown, legacy: unknown): string | null {
  if (oracle === null) return null
  if (typeof oracle === 'string' && /^\d+\.\d+\.\d+$/.test(oracle)) return oracle
  return typeof legacy === 'string' && /^\d+\.\d+\.\d+$/.test(legacy) ? '0.1.0' : null
}
