// oracleMcpTools.test.mts - synthetic red/green suite for the EQL MCP offline
// adapter. EVERY fixture here is synthetic: no network, no game, no user data.
// The expected tool names and arg keys are the upstream's own (server.ts at the
// pinned commit), verified by EQO; the payloads are invented on purpose.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ATTRIBUTION,
  MAX_TEXT_CHARS,
  MCP_TOOL_WHITELIST,
  TRUNCATION_MARKER,
  UPSTREAM,
  isWhitelistedTool,
  mcpEvidence,
  routeQuestion,
} from '../src/main/oracle/mcpTools/index'
import type { McpCall } from '../src/main/oracle/mcpTools/index'

interface SpyCall {
  calls: { tool: string; args: Record<string, unknown> }[]
  call: McpCall
}

function spyWith(respond: (tool: string, args: Record<string, unknown>) => unknown): SpyCall {
  const calls: SpyCall['calls'] = []
  const call: McpCall = async (tool, args) => {
    calls.push({ tool, args })
    return respond(tool, args)
  }
  return { calls, call }
}

/** The verified upstream toolResult shape: structuredContent + text arm. */
const structuredResponse = () => ({
  structuredContent: { synthetic: true },
  content: [{ type: 'text', text: 'synthetic summary\n\n{"synthetic":true}' }],
})
const okSpy = () => spyWith(structuredResponse)
const freshSignal = () => new AbortController().signal

test('the whitelist is exactly the 19 EQO-verified tools', () => {
  const expected = [
    'eql_class_combos',
    'eql_builds_classes', 'eql_builds_class', 'eql_builds_skills',
    'eql_builds_spell', 'eql_builds_spell_search',
    'eql_builds_abilities', 'eql_builds_ability', 'eql_builds_ability_search',
    'eql_builds_races', 'eql_builds_race', 'eql_builds_modes', 'eql_builds_provenance',
    'eql_client_command', 'eql_client_command_search',
    'eql_client_zones', 'eql_client_zone', 'eql_client_races', 'eql_client_race',
  ]
  assert.equal(MCP_TOOL_WHITELIST.length, 19)
  assert.equal(new Set(MCP_TOOL_WHITELIST).size, 19)
  assert.deepEqual([...MCP_TOOL_WHITELIST].sort(), [...expected].sort())
  const refused = [
    'eql_builds_skill', // the Run 820 trap: singular is NOT whitelisted
    'eql_client_manual_search', 'eql_client_manual_section', 'eql_client_storyline',
    'eql_client_storyline_search', 'eql_client_provenance', 'eql_youtube_search',
    'eql_builds_classs', 'eql_builds_classes ', '',
  ]
  for (const tool of refused) assert.equal(isWhitelistedTool(tool), false, tool)
})

test('unrelated questions return [] with zero call() invocations', async () => {
  const questions = [
    'what is the airspeed of an unladen swallow',
    'how do I bake a sourdough loaf',
    'random frogs and weather talk',
    'is pvp/pve balanced',
  ]
  for (const question of questions) {
    const spy = okSpy()
    assert.deepEqual(await mcpEvidence(question, spy.call, freshSignal()), [])
    assert.equal(spy.calls.length, 0)
    assert.deepEqual(routeQuestion(question), [])
  }
})

// One routing case per whitelisted tool (19 tools, 10 domains). Expected args
// use the upstream's own schema keys (verified at the pinned commit).
const ROUTING_CASES: { question: string; tool: string; args?: Record<string, unknown> }[] = [
  { question: 'list all the classes', tool: 'eql_builds_classes' },
  { question: 'tell me about the warrior class', tool: 'eql_builds_class', args: { id: 'warrior' } },
  { question: 'what skills does a monk get', tool: 'eql_builds_skills', args: { classId: 'monk' } },
  { question: 'what spells does a wizard learn', tool: 'eql_builds_spell_search', args: { query: 'wizard', classId: 'wizard' } },
  { question: 'the spell named Cure Lightning', tool: 'eql_builds_spell', args: { idOrName: 'cure lightning' } },
  { question: 'search AAs for fire', tool: 'eql_builds_ability_search', args: { query: 'fire' } },
  { question: 'list all AAs', tool: 'eql_builds_abilities' },
  { question: 'the ability named Foraging', tool: 'eql_builds_ability', args: { id: 'foraging' } },
  { question: 'what races are playable', tool: 'eql_builds_races' },
  { question: 'tell me about the iksar race', tool: 'eql_builds_race', args: { id: 'iksar' } },
  { question: 'tell me about the dwarf race', tool: 'eql_client_race', args: { idOrName: 'Dwarf' } },
  { question: 'look up raceid 128', tool: 'eql_client_race', args: { idOrName: '128' } },
  { question: 'what stances and invocations exist', tool: 'eql_builds_modes' },
  { question: 'data provenance and snapshot manifest', tool: 'eql_builds_provenance' },
  { question: 'what does /who do', tool: 'eql_client_command', args: { name: 'who' } },
  { question: 'search slash commands for pet', tool: 'eql_client_command_search', args: { query: 'pet' } },
  { question: 'what zones are there', tool: 'eql_client_zones' },
  { question: 'search zones for Freeport', tool: 'eql_client_zones', args: { query: 'freeport' } },
  { question: 'list the POIs in freeportwest', tool: 'eql_client_zone', args: { zone: 'freeportwest' } },
  { question: 'search the client race table for Skeleton', tool: 'eql_client_races', args: { query: 'skeleton' } },
  { question: 'plan a warrior cleric shaman combo', tool: 'eql_class_combos', args: { include: ['Warrior', 'Cleric', 'Shaman'] } },
]

for (const fixture of ROUTING_CASES) {
  test(`routes: ${fixture.question}`, async () => {
    const spy = okSpy()
    const records = await mcpEvidence(fixture.question, spy.call, freshSignal())
    assert.ok(spy.calls.length >= 1)
    for (const called of spy.calls) assert.ok(isWhitelistedTool(called.tool), called.tool)
    const hit = spy.calls.find((called) => called.tool === fixture.tool)
    assert.ok(hit, `expected ${fixture.tool}, got ${spy.calls.map((c) => c.tool).join(', ')}`)
    if (fixture.args) {
      for (const [key, value] of Object.entries(fixture.args)) {
        assert.deepEqual(hit.args[key], value, `${fixture.tool}.${key}`)
      }
    }
    assert.equal(records.length, spy.calls.length)
  })
}

test('the router never proposes a non-whitelisted tool', () => {
  const corpus = [
    ...ROUTING_CASES.map((fixture) => fixture.question),
    'list all the classes and the playable races',
    'what skills and spells does a shadow knight need',
    'tell me about the drakkin race and its modes',
    'zones and commands and AAs and combos all at once',
    'is pvp/pve balanced',
    'what is the airspeed of an unladen swallow',
  ]
  for (const question of corpus) {
    for (const request of routeQuestion(question)) {
      assert.ok(isWhitelistedTool(request.tool), `${request.tool} for "${question}"`)
      assert.notEqual(request.tool, 'eql_builds_skill')
    }
  }
})

test('args never carry the raw question, URLs or secret-like tokens', async () => {
  const secret = 'AKIAIOSFODNN7EXAMPLE0001'
  const hexKey = 'abcdef0123456789abcdef01234567'
  const question =
    `what spells match my key ${hexKey} or ${secret} or see https://evil.example.com/token=x for a wizard`
  const spy = okSpy()
  await mcpEvidence(question, spy.call, freshSignal())
  assert.ok(spy.calls.length >= 1)
  const blob = JSON.stringify(spy.calls)
  assert.ok(!blob.includes(secret))
  assert.ok(!blob.includes(hexKey))
  assert.ok(!blob.includes('://'))
  assert.ok(!blob.includes('evil'))
  for (const called of spy.calls) {
    assert.ok(!JSON.stringify(called.args).includes(question))
  }
})

test('query args respect the upstream length caps', async () => {
  const many = Array.from({ length: 40 }, (_, i) => `term${i}`).join(' ')
  const spy = okSpy()
  await mcpEvidence(`what spells match ${many} for a wizard`, spy.call, freshSignal())
  const hit = spy.calls.find((called) => called.tool === 'eql_builds_spell_search')
  assert.ok(hit)
  const query = hit.args.query
  assert.equal(typeof query, 'string')
  assert.ok((query as string).length <= 120)
})

test('structuredContent wins over the content text arm', async () => {
  const spy = spyWith(() => ({
    structuredContent: { from: 'structured' },
    content: [{ type: 'text', text: 'summary\n\n{"from":"text"}' }],
  }))
  const records = await mcpEvidence('list all the classes', spy.call, freshSignal())
  assert.equal(records.length, 1)
  assert.match(records[0].text, /structured/)
  assert.doesNotMatch(records[0].text, /"text"/)
})

test('content[].text fallback parses the JSON after the summary line', async () => {
  const payload = { results: [{ name: 'Cure Light' }], count: 1 }
  const spy = spyWith(() => ({
    content: [{ type: 'text', text: `Found 1 spell(s).\n\n${JSON.stringify(payload, null, 2)}` }],
  }))
  const records = await mcpEvidence('the spell named Cure Light', spy.call, freshSignal())
  assert.equal(records.length, 1)
  assert.match(records[0].text, /Cure Light/)
  assert.doesNotMatch(records[0].text, /Found 1 spell/)
})

test('malformed text is carried as bounded raw text, marked in the title', async () => {
  const spy = spyWith(() => ({ content: [{ type: 'text', text: 'not json at all {{{ broken' }] }))
  const records = await mcpEvidence('list all the classes', spy.call, freshSignal())
  assert.equal(records.length, 1)
  assert.match(records[0].text, /not json at all/)
  assert.match(records[0].title, /unparsed response/)
})

test('empty results produce no records and never throw', async () => {
  const empties: unknown[] = [
    null,
    undefined,
    {},
    { content: [] },
    { structuredContent: null, content: [{ type: 'image' }] },
    { content: [{ type: 'text', text: '   ' }] },
  ]
  for (const raw of empties) {
    const spy = spyWith(() => raw)
    assert.deepEqual(await mcpEvidence('list all the classes', spy.call, freshSignal()), [])
  }
})

test('records are plain client evidence with verified snapshot provenance', async () => {
  const spy = okSpy()
  const records = await mcpEvidence('list all the classes', spy.call, freshSignal())
  assert.equal(records.length, 1)
  const record = records[0]
  assert.deepEqual(Object.keys(record).sort(), ['attribution', 'date', 'id', 'kind', 'text', 'title', 'url'])
  assert.equal(record.kind, 'client')
  assert.ok(ATTRIBUTION.includes('everquest-legends-mcp v1.13.6'))
  assert.ok(ATTRIBUTION.includes('3d6294942c89a5ff80f5e5d7088086440a9d2374'))
  assert.match(record.attribution, /offline snapshot/i)
  assert.match(record.attribution, /not live game data/i)
  assert.equal(record.attribution, ATTRIBUTION)
  // The date is the VERIFIED pinned-commit date, never a live clock reading.
  assert.equal(record.date, UPSTREAM.snapshotIsoDate)
  assert.equal(record.date, '2026-11-14T23:06:11Z')
  assert.match(record.date as string, /^\d{4}-\d{2}-\d{2}T/)
  assert.notEqual(record.date, new Date().toISOString())
  assert.equal(record.url, UPSTREAM.url)
  assert.ok((record.url as string).startsWith('https://github.com/ArtSabintsev/everquest-legends-mcp'))
  assert.match(record.id, /^eqlmcp-[0-9a-f]{16}$/)
  assert.ok(record.text.length <= MAX_TEXT_CHARS)
  assert.ok(record.title.length > 0)
})

test('ids are deterministic and content-keyed', async () => {
  const runIds = async () => (await mcpEvidence('list all the classes', okSpy().call, freshSignal())).map((r) => r.id)
  const first = await runIds()
  const second = await runIds()
  assert.equal(first.length, 1)
  assert.deepEqual(first, second)
  const other = spyWith(() => ({ structuredContent: { from: 'other' } }))
  const third = await mcpEvidence('list all the classes', other.call, freshSignal())
  assert.notEqual(first[0], third[0].id)
})

test('an aborted signal up front makes zero calls and returns []', async () => {
  const controller = new AbortController()
  controller.abort()
  const spy = okSpy()
  assert.deepEqual(await mcpEvidence('list all the classes', spy.call, controller.signal), [])
  assert.equal(spy.calls.length, 0)
})

test('abort between calls stops the loop and discards the run', async () => {
  const controller = new AbortController()
  const spy = spyWith(() => {
    controller.abort()
    return structuredResponse()
  })
  const records = await mcpEvidence('list all the classes and the playable races', spy.call, controller.signal)
  assert.deepEqual(records, [])
  assert.equal(spy.calls.length, 1)
})

test('a rejected call is skipped without failing the rest', async () => {
  const spy = spyWith((tool) => {
    if (tool === 'eql_builds_races') throw new Error('host refused')
    return structuredResponse()
  })
  const records = await mcpEvidence('list all the classes and the playable races', spy.call, freshSignal())
  assert.equal(spy.calls.length, 2)
  assert.equal(records.length, 1)
  assert.match(records[0].title, /classes/i)
})

test('oversized payloads are truncated to the bound', async () => {
  const spy = spyWith(() => ({ structuredContent: { blob: 'x'.repeat(MAX_TEXT_CHARS * 2) } }))
  const records = await mcpEvidence('list all the classes', spy.call, freshSignal())
  assert.equal(records.length, 1)
  assert.ok(records[0].text.length <= MAX_TEXT_CHARS)
  assert.ok(records[0].text.endsWith(TRUNCATION_MARKER))
})