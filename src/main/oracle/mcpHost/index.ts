import * as builds from './upstream/builds'
import * as client from './upstream/client'
import { EQL_CLASS_SOURCE, generateClassCombinations, normalizeClassName } from './upstream/domain'

type Args = Record<string, unknown>
function text(input: unknown): string {
  if (typeof input !== 'string' || !input.trim() || input.length > 160 || Object.hasOwn(Object.prototype, input.trim())) {
    throw new Error('Invalid reference term.')
  }
  return input.trim()
}
function optional(value: unknown): string | undefined { return value === undefined ? undefined : text(value) }
function classes(input: unknown): string[] {
  if (input === undefined) return []
  if (!Array.isArray(input) || input.length > 16) throw new Error('Invalid classes.')
  return input.map(item => {
    const value = text(item)
    if (!normalizeClassName(value)) throw new Error('Unknown class.')
    return value
  })
}
function limit(args: Args): number {
  const n = args.limit ?? 12
  if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0) throw new Error('Invalid result limit.')
  return Math.min(50, n)
}
function idOrName(args: Args): string | number {
  const value = typeof args.idOrName === 'number' ? String(args.idOrName) : text(args.idOrName)
  return /^\d+$/.test(value) ? Number(value) : value
}

// Versioned, read-only subset of server.ts. No shell, generic tools, external server or model-supplied names.
const allowed = new Map<string, (a: Args) => unknown>([
  ['eql_class_combos', a => ({ combos: generateClassCombinations({ include: classes(a.include), exclude: classes(a.exclude), limit: limit(a) }),
    source: EQL_CLASS_SOURCE, note: 'Planning only. Does not validate race-specific primary-class unlocks.' })],
  ['eql_builds_classes', () => builds.listEqlBuildsClasses()],
  ['eql_builds_class', a => ({ class: builds.getEqlBuildsClass(text(a.id), {
    includeAbilities: a.includeAbilities === true, includeSkills: a.includeSkills === true, includeSpells: a.includeSpells === true }) ?? null })],
  ['eql_builds_races', a => builds.listEqlBuildsRaces(a.includeInactive === true)],
  ['eql_builds_race', a => ({ race: builds.getEqlBuildsRace(text(a.id)) ?? null })],
  ['eql_builds_spell_search', a => builds.searchEqlBuildsSpells(text(a.query), { classId: optional(a.classId), limit: limit(a) })],
  ['eql_builds_spell', a => ({ spell: builds.getEqlBuildsSpell(idOrName(a)) ?? null })],
  ['eql_builds_abilities', a => builds.listEqlBuildsAbilities({ classId: optional(a.classId), category: optional(a.category),
    group: optional(a.group), activatedOnly: a.activatedOnly === true })],
  ['eql_builds_ability_search', a => builds.searchEqlBuildsAbilities(text(a.query), { classId: optional(a.classId), category: optional(a.category), limit: limit(a) })],
  ['eql_builds_ability', a => ({ ability: builds.getEqlBuildsAbility(text(a.id)) ?? null })],
  ['eql_builds_skills', a => builds.listEqlBuildsSkills(text(a.classId)) ?? { skills: null }],
  ['eql_builds_modes', () => builds.listEqlBuildsModes()],
  ['eql_builds_provenance', () => builds.getEqlBuildsProvenance()],
  ['eql_client_command_search', a => client.searchEqlClientCommands(text(a.query), { limit: limit(a) })],
  ['eql_client_command', a => client.getEqlClientCommand(text(a.name)) ?? { command: null }],
  ['eql_client_races', a => a.query ? client.searchEqlClientRaces(text(a.query), { limit: limit(a) }) : client.listEqlClientRaces({ limit: limit(a) })],
  ['eql_client_race', a => client.getEqlClientRace(idOrName(a)) ?? { matches: [] }],
  ['eql_client_zones', a => client.listEqlClientZones({ query: optional(a.query), limit: limit(a) })],
  ['eql_client_zone', a => client.getEqlClientZone(text(a.zone))]
])

export async function invoke(name: string, args: Args, signal: AbortSignal) {
  signal.throwIfAborted()
  const call = allowed.get(name)
  if (!call) throw new Error('Unsupported EQL reference tool.')
  const structuredContent = await call(args)
  signal.throwIfAborted()
  return { structuredContent, content: [{ type: 'text', text: JSON.stringify(structuredContent).slice(0, 8000) }] }
}
