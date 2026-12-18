/**
 * Ask-data E rework, item 1: OWNERSHIP. Never attribute another character's dump to the current
 * identity — a dump is read and reported as the verified character's only when its file name
 * states BOTH the name AND the server and both equal the verified active identity. Without a
 * verified identity the lane returns NO character-specific results; a name-only (serverless)
 * match is AMBIGUOUS, never owned.
 *
 * Every entity here is FICTIONAL (EQO: no samples with private names): Testhero/Otherhero on
 * testserver/otherserver. The tree deliberately makes the WRONG answers the tempting ones: the
 * other character's dumps are NEWER, and a same-name-different-server file is the newest of all.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { collectGameFileInventory } from '../src/main/oracle/gameFiles/inventory.ts'
import { evidenceRecords } from '../src/main/oracle/gameFiles/records.ts'
import { verifiedIdentity, ownerVerdict } from '../src/main/oracle/gameFiles/identity.ts'
import type { ActiveIdentity } from '../src/main/oracle/gameFiles/types.ts'
import type { FsDeps, WalkEntry } from '../src/main/oracle/gameFiles/walk.ts'

interface FakeNode {
  type: 'file' | 'dir' | 'symlink'
  size?: number
  mtimeMs?: number
  children?: Record<string, FakeNode>
}

function file(size: number, mtimeMs: number): FakeNode {
  return { type: 'file', size, mtimeMs }
}
function dir(children: Record<string, FakeNode>): FakeNode {
  return { type: 'dir', children }
}

function lookup(tree: Record<string, FakeNode>, path: string): FakeNode | null {
  if (path === 'ROOT') return tree[''] ?? null
  if (!path.startsWith('ROOT/')) return null
  let node: FakeNode | undefined = tree['']
  for (const seg of path.slice('ROOT/'.length).split('/').filter((s) => s !== '')) {
    node = node?.children?.[seg]
    if (node === undefined) return null
  }
  return node ?? null
}

function fakeDeps(tree: Record<string, FakeNode>): FsDeps {
  return {
    async listDir(path: string): Promise<WalkEntry[]> {
      const node = lookup(tree, path)
      if (node === null || node.type !== 'dir') {
        const err = new Error(`ENOENT: ${path}`) as NodeJS.ErrnoException
        err.code = 'ENOENT'
        throw err
      }
      return Object.entries(node.children ?? {}).map(([name, child]) => ({
        name,
        kind: child.type === 'symlink' ? 'symlink' : child.type === 'dir' ? 'directory' : 'file'
      }))
    },
    async lstat(path: string) {
      const node = lookup(tree, path)
      if (node === null) return null
      const kind = node.type === 'dir' ? 'directory' : node.type === 'symlink' ? 'symlink' : 'file'
      return { kind, size: node.size ?? 0, mtimeMs: node.mtimeMs ?? 0 }
    }
  }
}

// ---------------------------------------------------------------------------
// Fictional verified samples (EQO's sanitized schemas, invented entities).
// ---------------------------------------------------------------------------

const ACHIEVEMENTS_TEXT = [
  'Untapped Potential: Classes',
  'I\tPrimary Class Unlock - Bard',
  'C\t\tObtain Mask of Song.',
  ''
].join('\n')

// A DIFFERENT character's dump with a DIFFERENT row count: if ownership ever leaks, the rows
// number gives it away.
const OTHER_ACHIEVEMENTS_TEXT = [
  'Untapped Potential: Classes',
  'I\tPrimary Class Unlock - Cleric',
  ''
].join('\n')

const SPELLBOOK_TEXT = ['1\tSpell of Testing', '12\tSecond Row Spell', '35\tThird'].join('\n')
const MISSING_TEXT = ['50\tMissing One', '60\tMissing Two'].join('\n')
const FACTIONS_TEXT = [
  'ID\tName\tStandingValue\tPointsToMax',
  '12\tAlly of Testing\t150\t200',
  '13\tKilljoy of Testing\t-40\t0'
].join('\n')
const RECIPES_TEXT = '4219\tTempered Testing Bracer'
const LF_TEXT = ['#ITEM_ID^FILTER_ID^ICON_ID^ITEM_NAME', '101^2^3^Testing Trinket', '202^2^5^Testing Ward'].join('\n')
const LO1_TEXT = [
  '[Combat]',
  'AttackOnAssist=1',
  'UseImpliedHealing=0',
  'AutoAttackRangeAutoSwitch=1',
  'SomeOtherKey=7',
  '[Other]',
  'AttackOnAssist=9'
].join('\n')

const TEST_IDENTITY: ActiveIdentity = { name: 'Testhero', server: 'testserver' }

// The tree: the verified character's files plus three tempting wrong answers — another
// character (newer), the same name on another server (newest), and the serverless legacy form.
const OWNERSHIP_TREE: Record<string, FakeNode> = {
  '': dir({
    'Testhero_testserver-Achievements.txt': file(1000, 1_700_100_000_000),
    'Otherhero_testserver-Achievements.txt': file(1000, 1_700_900_000_000),
    'Testhero_otherserver-Achievements.txt': file(1000, 1_701_000_000_000),
    'Testhero-Achievements.txt': file(1000, 1_700_950_000_000),
    'Testhero_testserver-PAL-Spellbook.txt': file(500, 1_700_200_000_000),
    'Otherhero_testserver-PAL-Spellbook.txt': file(500, 1_700_800_000_000),
    'Testhero_testserver-PAL-MissingSpells.txt': file(500, 1_700_200_000_000),
    'Testhero_testserver-RNG-MissingSpells.txt': file(500, 1_700_200_000_000),
    'Testhero_testserver-PAL-Factions.txt': file(500, 1_700_200_000_000),
    'Testhero_testserver-Blacksmithing-Recipes.txt': file(500, 1_700_200_000_000),
    'Testhero_testserver_LO1.ini': file(300, 1_700_200_000_000),
    'Otherhero_testserver_LO1.ini': file(300, 1_700_800_000_000),
    userdata: dir({
      'LF_Testhero_testserver.ini': file(400, 1_700_200_000_000),
      'LF_Otherhero_testserver.ini': file(400, 1_700_800_000_000)
    })
  })
}

const DUMP_TEXTS = new Map<string, string>([
  ['ROOT/Testhero_testserver-Achievements.txt', ACHIEVEMENTS_TEXT],
  ['ROOT/Otherhero_testserver-Achievements.txt', OTHER_ACHIEVEMENTS_TEXT],
  ['ROOT/Testhero_testserver-PAL-Spellbook.txt', SPELLBOOK_TEXT],
  ['ROOT/Otherhero_testserver-PAL-Spellbook.txt', OTHER_ACHIEVEMENTS_TEXT],
  ['ROOT/Testhero_testserver-PAL-MissingSpells.txt', MISSING_TEXT],
  ['ROOT/Testhero_testserver-RNG-MissingSpells.txt', MISSING_TEXT],
  ['ROOT/Testhero_testserver-PAL-Factions.txt', FACTIONS_TEXT],
  ['ROOT/Testhero_testserver-Blacksmithing-Recipes.txt', RECIPES_TEXT],
  ['ROOT/Testhero_testserver_LO1.ini', LO1_TEXT],
  ['ROOT/Otherhero_testserver_LO1.ini', 'OTHER'],
  ['ROOT/userdata/LF_Testhero_testserver.ini', LF_TEXT],
  ['ROOT/userdata/LF_Otherhero_testserver.ini', LF_TEXT]
])

async function collectWith(tree: Record<string, FakeNode>, identity: ActiveIdentity | null) {
  const readCalls: string[] = []
  const inv = await collectGameFileInventory({
    root: 'ROOT',
    logsDirName: 'Logs',
    mapsDirName: 'maps',
    deps: {
      ...fakeDeps(tree),
      async readDumpText(path: string): Promise<string | null> {
        readCalls.push(path)
        return DUMP_TEXTS.get(path) ?? null
      }
    },
    identity,
    signal: new AbortController().signal
  })
  return { inv, readCalls }
}

// ---------------------------------------------------------------------------
// verifiedIdentity + ownerVerdict — the gate itself.
// ---------------------------------------------------------------------------

test('verifiedIdentity refuses the resolver fallback and empty halves', () => {
  assert.equal(verifiedIdentity(null), null)
  assert.equal(verifiedIdentity({ name: '', server: 'testserver', logPath: 'x' }), null)
  assert.equal(verifiedIdentity({ name: '  ', server: '  ', logPath: 'x' }), null)
  assert.equal(verifiedIdentity({ name: 'Testhero', server: '', logPath: 'x' }), null)
  // The resolver's not-a-name fallback is a statement of NOT knowing, never an identity.
  assert.equal(verifiedIdentity({ name: 'Unknown', server: 'unknown', logPath: 'x' }), null)
  assert.deepEqual(verifiedIdentity({ name: ' Testhero ', server: ' testserver ', logPath: 'x' }), TEST_IDENTITY)
})

test('ownerVerdict is exact: name AND server, case-insensitively; never a prefix', () => {
  assert.equal(ownerVerdict('testhero_testserver', TEST_IDENTITY), 'owned')
  assert.equal(ownerVerdict('TESTHERO_TESTSERVER', TEST_IDENTITY), 'owned')
  // Serverless legacy form: the name matches, the server is unverifiable.
  assert.equal(ownerVerdict('testhero', TEST_IDENTITY), 'legacy')
  // Another character, and the same name on another server, are foreign.
  assert.equal(ownerVerdict('otherhero_testserver', TEST_IDENTITY), 'foreign')
  assert.equal(ownerVerdict('testhero_otherserver', TEST_IDENTITY), 'foreign')
  assert.equal(ownerVerdict('testhero_testserverx', TEST_IDENTITY), 'foreign')
})

// ---------------------------------------------------------------------------
// Two-character / two-server isolation: the tempting wrong answers lose.
// ---------------------------------------------------------------------------

test('ownership: the verified character\'s dump is chosen even when others are newer', async () => {
  const { inv, readCalls } = await collectWith(OWNERSHIP_TREE, TEST_IDENTITY)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.ok(achievements)
  assert.equal(achievements!.ownership, 'owned')
  assert.equal(achievements!.found, true)
  // Four files of this shape exist; exactly one is the verified character's.
  assert.equal(achievements!.matchCount, 4)
  assert.equal(achievements!.chosenRel, 'Testhero_testserver-Achievements.txt')
  // The read produced THIS character's rows, not the newer neighbour's.
  assert.equal(inv.achievements?.rows, 2) // category + achievement, the Testhero text
  assert.ok(!readCalls.some((p) => p.includes('Otherhero')), 'another character\'s dump was read')
  assert.ok(!readCalls.some((p) => p.includes('otherserver')), 'another server\'s dump was read')
  assert.ok(!readCalls.some((p) => p === 'ROOT/Testhero-Achievements.txt'), 'the serverless legacy form was read')
})

test('ownership: class spellbook and missing-spells readings are the verified character\'s', async () => {
  const { inv } = await collectWith(OWNERSHIP_TREE, TEST_IDENTITY)
  const spellbook = inv.dumps.find((d) => d.id === 'classSpellbook' && d.token === 'PAL')
  assert.ok(spellbook)
  assert.equal(spellbook!.ownership, 'owned')
  assert.equal(spellbook!.matchCount, 2) // Testhero's and Otherhero's
  assert.equal(spellbook!.chosenRel, 'Testhero_testserver-PAL-Spellbook.txt')
  const spellReading = inv.readings.find((r) => r.id === 'classSpellbook' && r.token === 'PAL')
  assert.ok(spellReading)
  assert.equal(spellReading!.state, 'read')
  assert.equal(spellReading!.rows, 3)
  assert.deepEqual(spellReading!.spellRows?.[0], { level: 1, spell: 'Spell of Testing' })

  const missingPal = inv.readings.find((r) => r.id === 'classMissing' && r.token === 'PAL')
  const missingRng = inv.readings.find((r) => r.id === 'classMissing' && r.token === 'RNG')
  assert.ok(missingPal)
  assert.equal(missingPal!.state, 'read')
  assert.equal(missingPal!.rows, 2)
  assert.ok(missingRng)
  assert.equal(missingRng!.state, 'read')
  assert.equal(missingRng!.rows, 2)
})

test('ownership: factions and recipes readings are the verified character\'s', async () => {
  const { inv } = await collectWith(OWNERSHIP_TREE, TEST_IDENTITY)
  const factions = inv.readings.find((r) => r.id === 'factionsDump')
  assert.ok(factions)
  assert.equal(factions!.state, 'read')
  assert.equal(factions!.rows, 2)
  assert.equal(factions!.factionRows?.[1]?.standing, -40) // the signed column survives

  const recipes = inv.readings.find((r) => r.id === 'recipes')
  assert.ok(recipes)
  assert.equal(recipes!.token, 'Blacksmithing')
  assert.equal(recipes!.state, 'read')
  assert.equal(recipes!.rows, 1)
})

test('ownership: loot filter and combat settings readings obey the owner\'s key restriction', async () => {
  const { inv, readCalls } = await collectWith(OWNERSHIP_TREE, TEST_IDENTITY)
  const loot = inv.readings.find((r) => r.id === 'lootFilter')
  assert.ok(loot)
  assert.equal(loot!.state, 'read')
  assert.equal(loot!.rows, 2)
  assert.equal(loot!.lootRows?.[0]?.itemName, 'Testing Trinket')

  const combat = inv.readings.find((r) => r.id === 'combatIni')
  assert.ok(combat)
  assert.equal(combat!.state, 'read')
  // The owner's restriction: ONLY the three allowed keys, integers only, never another key.
  assert.deepEqual(combat!.combat, { AttackOnAssist: 1, UseImpliedHealing: 0, AutoAttackRangeAutoSwitch: 1 })
  assert.ok(!readCalls.some((p) => p.includes('Otherhero')), 'another character\'s family dump was read')
})

test('ownership: records carry no names and personal results are kind character', async () => {
  const { inv } = await collectWith(OWNERSHIP_TREE, TEST_IDENTITY)
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  for (const r of records) {
    assert.notEqual(r.kind, 'notes', `false category notes on ${r.id}`)
    assert.ok(!r.text.includes('Testhero'), `name leaked into ${r.id}`)
    assert.ok(!r.text.includes('Otherhero'), `name leaked into ${r.id}`)
    assert.ok(!r.text.includes('otherserver'), `server leaked into ${r.id}`)
    assert.ok(!r.text.includes('ROOT'), `path leaked into ${r.id}`)
  }
  // The personal readings exist and are the character kind.
  const personal = records.filter((r) => r.kind === 'character')
  const ids = personal.map((r) => r.id)
  assert.ok(ids.includes('oracle-gamefiles:achievements'))
  assert.ok(ids.includes('oracle-gamefiles:class-spells'))
  assert.ok(ids.includes('oracle-gamefiles:factions'))
  assert.ok(ids.includes('oracle-gamefiles:recipes'))
  assert.ok(ids.includes('oracle-gamefiles:loot-filter'))
  assert.ok(ids.includes('oracle-gamefiles:combat-ini'))
  const classSpells = records.find((r) => r.id === 'oracle-gamefiles:class-spells')
  assert.match(classSpells!.text, /PAL: 3 learned, 2 missing/)
  assert.match(classSpells!.text, /RNG: no spellbook dump, 2 missing/)
})

// ---------------------------------------------------------------------------
// The explicit unavailable / ambiguous states — never character-specific results.
// ---------------------------------------------------------------------------

test('ownership: no verified identity means NO character-specific results, stated explicitly', async () => {
  const { inv, readCalls } = await collectWith(OWNERSHIP_TREE, null)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.ownership, 'unverified')
  assert.equal(achievements?.found, true) // the machine fact survives
  assert.equal(achievements?.matchCount, 4)
  assert.equal(achievements?.chosenRel, null)
  assert.equal(inv.achievements?.found, false)
  assert.equal(inv.readings.length, 0)
  assert.equal(readCalls.length, 0, 'nothing may be read without a verified identity')

  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /unverified/)
  assert.ok(!records.some((r) => r.id === 'oracle-gamefiles:achievements'), 'character-specific result without identity')
  assert.ok(!records.some((r) => r.id === 'oracle-gamefiles:class-spells'))
  const gaps = records.find((r) => r.id === 'oracle-gamefiles:gaps')
  assert.match(gaps!.text, /unverified/)
})

test('ownership: the serverless legacy form is AMBIGUOUS, never owned', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({ 'Testhero-Achievements.txt': file(1000, 1_700_100_000_000) })
  }
  const { inv, readCalls } = await collectWith(tree, TEST_IDENTITY)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.ownership, 'ambiguous')
  assert.equal(achievements?.found, true)
  assert.equal(achievements?.chosenRel, null)
  assert.equal(inv.achievements?.found, false)
  assert.equal(readCalls.length, 0)
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /ambiguous/)
})

test('ownership: a same-name different-server dump is foreign, stated as other owners', async () => {
  const tree: Record<string, FakeNode> = {
    '': dir({ 'Testhero_otherserver-Achievements.txt': file(1000, 1_700_100_000_000) })
  }
  const { inv, readCalls } = await collectWith(tree, TEST_IDENTITY)
  const achievements = inv.dumps.find((d) => d.id === 'achievements')
  assert.equal(achievements?.ownership, 'none')
  assert.equal(achievements?.found, true)
  assert.equal(achievements?.matchCount, 1)
  assert.equal(achievements?.chosenRel, null)
  assert.equal(inv.achievements?.found, false)
  assert.equal(readCalls.length, 0)
  const records = evidenceRecords({ inventory: inv, nowIso: '2026-12-17T00:00:00.000Z' })
  const dumps = records.find((r) => r.id === 'oracle-gamefiles:output-dumps')
  assert.match(dumps!.text, /other owners/)
  assert.ok(!dumps!.text.includes('otherserver'))
})