/**
 * Ask-data E rework: the VERIFIED dump readers. Every schema here is EQO's sanitized verified
 * sample (board comment, 2026-12-17) rendered with FICTIONAL entities — no real names, no real
 * dumps. The law under test: a parser REFUSES what it does not know (wrong field count,
 * non-integer where the schema says integer, missing header) instead of half-reading it, and the
 * LO1 reader structurally cannot return anything but the three allowed [Combat] keys.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DUMP_FAMILIES,
  familyLocationOk,
  matchFamilyShape,
  matchesFamilyShape,
  parseCombatIni,
  parseFactionsDump,
  parseLevelSpellDump,
  parseLootFilterIni,
  parseRecipesDump
} from '../src/main/oracle/gameFiles/verifiedDumps.ts'

// ---------------------------------------------------------------------------
// Level + spell (Spellbook / MissingSpells): TAB-separated, no header.
// ---------------------------------------------------------------------------

test('parseLevelSpellDump reads the verified level+spell shape', () => {
  const parsed = parseLevelSpellDump(['1\tSpell of Testing', '12\tSecond Row Spell', '70\tTop Row Spell'].join('\n'))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 3)
  assert.deepEqual(parsed.rows[1], { level: 12, spell: 'Second Row Spell' })
})

test('parseLevelSpellDump refuses every shape it does not know', () => {
  // A header is NOT part of this format: "Level<TAB>Spell" is a data row that fails validation.
  assert.equal(parseLevelSpellDump('Level\tSpell').ok, false)
  assert.equal(parseLevelSpellDump('12').ok, false) // one field
  assert.equal(parseLevelSpellDump('12\tSpell\textra').ok, false) // three fields
  assert.equal(parseLevelSpellDump('abc\tSpell').ok, false) // level not an integer
  assert.equal(parseLevelSpellDump('-5\tSpell').ok, false) // negative level
  assert.equal(parseLevelSpellDump('12\t   ').ok, false) // empty spell name
  // CRLF tolerance: a dump that lost its LFs still reads.
  const crlf = parseLevelSpellDump('1\tSpell of Testing\r\n12\tSecond\r\n')
  assert.equal(crlf.ok, true)
  if (crlf.ok) assert.equal(crlf.rows.length, 2)
})

// ---------------------------------------------------------------------------
// Factions: the verified header, then integer / text / signed integer / integer.
// ---------------------------------------------------------------------------

const FACTIONS_HEADER = 'ID\tName\tStandingValue\tPointsToMax'

test('parseFactionsDump reads the verified factions table', () => {
  const parsed = parseFactionsDump([
    FACTIONS_HEADER,
    '12\tAlly of Testing\t150\t200',
    '13\tKilljoy of Testing\t-40\t0',
    '14\tMaxed Testing\t200\t200'
  ].join('\n'))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 3)
  assert.deepEqual(parsed.rows[1], { id: 13, name: 'Killjoy of Testing', standing: -40, pointsToMax: 0 })
})

test('parseFactionsDump refuses a missing or wrong header and bad rows', () => {
  assert.equal(parseFactionsDump('12\tAlly\t150\t200').ok, false) // header missing, data first
  assert.equal(parseFactionsDump('ID\tName\tStanding').ok, false) // wrong header
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\n12\tAlly\t150`).ok, false) // three fields
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\n12\tAlly\t150\t200\tx`).ok, false) // five fields
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\nx\tAlly\t150\t200`).ok, false) // id not integer
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\n12\t \t150\t200`).ok, false) // empty name
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\n12\tAlly\tabc\t200`).ok, false) // standing not integer
  assert.equal(parseFactionsDump(`${FACTIONS_HEADER}\n12\tAlly\t150\tx`).ok, false) // points not integer
  assert.equal(parseFactionsDump('').ok, false) // empty file
})

// ---------------------------------------------------------------------------
// Recipes: integer TAB item name, no header.
// ---------------------------------------------------------------------------

test('parseRecipesDump reads the verified recipes shape', () => {
  const parsed = parseRecipesDump(['4219\tTempered Testing Bracer', '4220\tSecond Testing Item'].join('\n'))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 2)
  assert.deepEqual(parsed.rows[0], { id: 4219, item: 'Tempered Testing Bracer' })
})

test('parseRecipesDump refuses what it does not know', () => {
  assert.equal(parseRecipesDump('4219').ok, false) // one field
  assert.equal(parseRecipesDump('4219\tItem\textra').ok, false) // three fields
  assert.equal(parseRecipesDump('abc\tItem').ok, false) // id not integer
  assert.equal(parseRecipesDump('4219\t').ok, false) // empty item
})

// ---------------------------------------------------------------------------
// Loot filter (userdata LF ini): the caret header, then numeric^numeric^numeric^name.
// ---------------------------------------------------------------------------

const LOOT_HEADER = '#ITEM_ID^FILTER_ID^ICON_ID^ITEM_NAME'

test('parseLootFilterIni reads the verified loot-filter shape', () => {
  const parsed = parseLootFilterIni([
    LOOT_HEADER,
    '101^2^3^Testing Trinket',
    '202^2^5^Testing Ward'
  ].join('\n'))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 2)
  assert.deepEqual(parsed.rows[0], { itemId: 101, filterId: 2, iconId: 3, itemName: 'Testing Trinket' })
})

test('parseLootFilterIni refuses a missing header and bad rows', () => {
  assert.equal(parseLootFilterIni('101^2^3^Testing Trinket').ok, false) // header missing
  assert.equal(parseLootFilterIni('#ITEM_ID^FILTER_ID^ITEM_NAME').ok, false) // wrong header
  assert.equal(parseLootFilterIni(`${LOOT_HEADER}\n101^2^3`).ok, false) // three fields
  assert.equal(parseLootFilterIni(`${LOOT_HEADER}\n101^2^3^x^y`).ok, false) // five fields
  assert.equal(parseLootFilterIni(`${LOOT_HEADER}\nx^2^3^Item`).ok, false) // non-numeric id
  assert.equal(parseLootFilterIni(`${LOOT_HEADER}\n101^2^3^`).ok, false) // empty name
})

// ---------------------------------------------------------------------------
// Combat settings (LO1 ini): the THREE allowed keys, structurally nothing else.
// ---------------------------------------------------------------------------

test('parseCombatIni returns ONLY the three allowed [Combat] keys', () => {
  const settings = parseCombatIni([
    '[Combat]',
    'AttackOnAssist=1',
    'UseImpliedHealing=0',
    'AutoAttackRangeAutoSwitch=1',
    'SomeOtherKey=7',
    'AutoAttack=1',
    '[Other]',
    'AttackOnAssist=9'
  ].join('\n'))
  // deepEqual against the exact allowed shape: any extra key or raw text would fail here.
  assert.deepEqual(settings, { AttackOnAssist: 1, UseImpliedHealing: 0, AutoAttackRangeAutoSwitch: 1 })
})

test('parseCombatIni leaves a non-integer or absent allowed key null and never invents one', () => {
  const settings = parseCombatIni(['[Combat]', 'AttackOnAssist=abc', 'UseImpliedHealing=0'].join('\n'))
  assert.deepEqual(settings, { AttackOnAssist: null, UseImpliedHealing: 0, AutoAttackRangeAutoSwitch: null })
  const none = parseCombatIni('[Other]\nAttackOnAssist=1')
  assert.deepEqual(none, { AttackOnAssist: null, UseImpliedHealing: null, AutoAttackRangeAutoSwitch: null })
})

// ---------------------------------------------------------------------------
// Shape matchers and location rules.
// ---------------------------------------------------------------------------

test('matchFamilyShape extracts the token and owner of every verified family', () => {
  const sb = matchFamilyShape('Testhero_testserver-PAL-Spellbook.txt')
  assert.deepEqual(sb, { family: 'classSpellbook', token: 'PAL', owner: 'testhero_testserver' })
  const ms = matchFamilyShape('Testhero_testserver-RNG-MissingSpells.txt')
  assert.deepEqual(ms, { family: 'classMissing', token: 'RNG', owner: 'testhero_testserver' })
  const fac = matchFamilyShape('Testhero_testserver-PAL-Factions.txt')
  assert.deepEqual(fac, { family: 'factionsDump', token: 'PAL', owner: 'testhero_testserver' })
  const rec = matchFamilyShape('Testhero_testserver-Blacksmithing-Recipes.txt')
  assert.deepEqual(rec, { family: 'recipes', token: 'Blacksmithing', owner: 'testhero_testserver' })
  const lf = matchFamilyShape('LF_Testhero_testserver.ini')
  assert.deepEqual(lf, { family: 'lootFilter', token: null, owner: 'testhero_testserver' })
  const lo1 = matchFamilyShape('Testhero_testserver_LO1.ini')
  assert.deepEqual(lo1, { family: 'combatIni', token: null, owner: 'testhero_testserver' })
})

test('matchFamilyShape refuses backups, the bare registry forms, and unrelated names', () => {
  // The LO1 name must END exactly at _LO1.ini: a backup never matches.
  assert.equal(matchFamilyShape('Testhero_testserver_LO1_backup.ini'), null)
  assert.equal(matchFamilyShape('Testhero_testserver_LO1.ini.bak'), null)
  assert.equal(matchFamilyShape('Testhero_testserver_LO2.ini'), null)
  // The bare registry forms (no class token) are the registry's, not the families'.
  assert.equal(matchFamilyShape('Testhero_testserver-Spellbook.txt'), null)
  assert.equal(matchFamilyShape('Testhero_testserver-Factions.txt'), null)
  assert.equal(matchesFamilyShape('Testhero_testserver-Achievements.txt'), false)
  assert.equal(matchesFamilyShape('eqclient.ini'), false)
})

test('familyLocationOk enforces the verified locations', () => {
  assert.equal(familyLocationOk('lootFilter', 'userdata/LF_Testhero_testserver.ini'), true)
  assert.equal(familyLocationOk('lootFilter', 'LF_Testhero_testserver.ini'), false) // root is not the verified home
  assert.equal(familyLocationOk('combatIni', 'Testhero_testserver_LO1.ini'), true)
  assert.equal(familyLocationOk('combatIni', 'userdata/Testhero_testserver_LO1.ini'), true)
  assert.equal(familyLocationOk('classSpellbook', 'userdata/Testhero_testserver-PAL-Spellbook.txt'), false)
  assert.equal(familyLocationOk('classSpellbook', 'Testhero_testserver-PAL-Spellbook.txt'), true)
  assert.equal(DUMP_FAMILIES.length, 6)
})