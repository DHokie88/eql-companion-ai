import test from 'node:test'
import assert from 'node:assert/strict'
import { personalEvidence, classifyQuestion } from '../src/main/oracle/personal/index.ts'
import { MOCK_CHARACTER, MOCK_CHARACTER_SHEET, MOCK_LOADOUT_BOOK } from './oraclePersonalFixtures.mts'

const signal = new AbortController().signal
const sources = {
  getActiveCharacter: () => MOCK_CHARACTER,
  serveModule: async () => null,
  matchingLoadout: () => null,
  getComboCorrections: () => []
}
test('personal lookup uses the app characterId key, not a second namespace', async () => {
  let observed = ''
  await personalEvidence('What is my class?', signal, {
    ...sources, getLoadoutBook: id => { observed = id; return MOCK_LOADOUT_BOOK }
  } as Parameters<typeof personalEvidence>[2])
  assert.equal(observed, 'primitive_freeport')
})
test('inventory searches the entire dump before limiting or reserving evidence slots', async () => {
  const carry = structuredClone(MOCK_CHARACTER_SHEET.carry)
  carry.rows = [...Array(100).fill(carry.rows[0]), carry.rows[1]]
  const result = await personalEvidence('Do I have Mote of Minor Potential?', signal, {
    ...sources, buildCharacterSheet: async () => ({ ...MOCK_CHARACTER_SHEET, carry })
  } as Parameters<typeof personalEvidence>[2])
  assert.match(result[0]?.text ?? '', /Minor Potential.*Bank Slot 1/)
  assert.equal(result[0].date, MOCK_CHARACTER_SHEET.loadedAt)
})
test('personal questions select the live feed rather than only catalog words', () => {
  assert.equal(classifyQuestion('What was I wearing?').intent, 'gear')
  assert.equal(classifyQuestion('What is my DPS?').intent, 'combat-last-fight')
  assert.equal(classifyQuestion('Where am I?').intent, 'character-summary')
  assert.equal(classifyQuestion('How much healing did I do?').intent, 'combat-last-fight')
})
