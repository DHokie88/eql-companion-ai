// Question -> whitelisted ToolRequest plan. RULES:
// - Only the 19 whitelisted tools are ever proposed; a domain with no
//   answerable tool (e.g. skills with no class detected) proposes NOTHING.
// - Unrelated questions propose nothing, so mcpEvidence makes zero calls.
// - Args carry sanitized terms and vocabulary-mapped entity ids only - never
//   the raw question. Every matching domain contributes; duplicates collapse.

import {
  detectClasses,
  detectRaces,
  sanitizeTerms,
  tokenize,
} from './sanitize'
import type { ClassEntity, RaceEntity } from './vocabulary'
import type { ToolRequest } from './types'

/** Bounded so one question can never fan out into an unbounded call storm. */
export const MAX_REQUESTS_PER_QUESTION = 6

export interface RouteContext {
  tokens: string[]
  classes: ClassEntity[]
  races: RaceEntity[]
  command: string | null
  has: (word: string) => boolean
  hasAny: (words: readonly string[]) => boolean
  query: (maxLen: number) => string
}

export function buildContext(question: string): RouteContext {
  const tokens = tokenize(question)
  const tokenSet = new Set(tokens)
  return {
    tokens,
    classes: detectClasses(tokens),
    races: detectRaces(tokens),
    command: tokens.find((t) => t.startsWith('/') && t.length > 1) ?? null,
    has: (word) => tokenSet.has(word),
    hasAny: (words) => words.some((w) => tokenSet.has(w)),
    query: (maxLen) => sanitizeTerms(tokens, maxLen).query,
  }
}

export type DomainRule = (ctx: RouteContext) => ToolRequest[]

function provenanceRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['provenance', 'manifest', 'extracted'])) return []
  return [{ tool: 'eql_builds_provenance', args: {}, entity: null }]
}

function modesRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['stance', 'stances', 'invocation', 'invocations', 'modes'])) return []
  return [{ tool: 'eql_builds_modes', args: {}, entity: null }]
}

function combosRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['combo', 'combos', 'combination', 'combinations', 'comp', 'comps'])) return []
  const include = ctx.classes.map((c) => c.name)
  const args: Record<string, unknown> = include.length > 0 ? { include } : {}
  return [{ tool: 'eql_class_combos', args, entity: include.join(', ') || null }]
}

const ZONE_KEY_RE = /^[a-z][a-z0-9]{3,}$/

function zoneKeyCandidate(ctx: RouteContext): string | null {
  if (!ctx.hasAny(['poi', 'pois', 'landmark', 'landmarks', 'map'])) return null
  for (const token of ctx.tokens) {
    if (!ZONE_KEY_RE.test(token)) continue
    if (isNonEntityToken(ctx, token)) continue
    return token
  }
  return null
}

function isNonEntityToken(ctx: RouteContext, token: string): boolean {
  const sanitized = sanitizeTerms([token], 80)
  return sanitized.terms.length === 0 || ctx.classes.some((c) => c.id === token)
}

function zonesRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['zone', 'zones', 'poi', 'pois', 'landmark', 'landmarks'])) return []
  const zoneKey = zoneKeyCandidate(ctx)
  if (zoneKey) return [{ tool: 'eql_client_zone', args: { zone: zoneKey }, entity: zoneKey }]
  const query = ctx.query(80)
  const args: Record<string, unknown> = query.length > 0 ? { query } : {}
  return [{ tool: 'eql_client_zones', args, entity: query || null }]
}

function commandsRule(ctx: RouteContext): ToolRequest[] {
  if (ctx.command) {
    const name = ctx.command.slice(1)
    return [{ tool: 'eql_client_command', args: { name }, entity: name }]
  }
  if (!ctx.hasAny(['command', 'commands', 'slash'])) return []
  const query = ctx.query(120)
  if (query.length === 0) return []
  return [{ tool: 'eql_client_command_search', args: { query }, entity: query }]
}

function raceEntityRequest(ctx: RouteContext, race: RaceEntity): ToolRequest {
  if (race.buildsId && !ctx.hasAny(['client', 'model', 'models', 'npc', 'racedata'])) {
    return { tool: 'eql_builds_race', args: { id: race.buildsId }, entity: race.name }
  }
  return { tool: 'eql_client_race', args: { idOrName: race.name }, entity: race.name }
}

function racesRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['race', 'races', 'raceid', 'racedata'])) return []
  const numeric = ctx.tokens.find((t) => /^\d+$/.test(t))
  if (numeric && (ctx.has('raceid') || ctx.hasAny(['client', 'model', 'npc']))) {
    return [{ tool: 'eql_client_race', args: { idOrName: numeric }, entity: `RaceID ${numeric}` }]
  }
  const race = ctx.races[0]
  if (race) return [raceEntityRequest(ctx, race)]
  const clientSide = ctx.hasAny(['client', 'model', 'models', 'npc', 'racedata'])
  if (!clientSide) return [{ tool: 'eql_builds_races', args: {}, entity: null }]
  const query = ctx.query(120)
  const args: Record<string, unknown> = query.length > 0 ? { query } : {}
  return [{ tool: 'eql_client_races', args, entity: query || null }]
}

function skillsRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['skill', 'skills'])) return []
  const cls = ctx.classes[0]
  if (!cls) return []
  return [{ tool: 'eql_builds_skills', args: { classId: cls.id }, entity: cls.name }]
}

function spellsRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['spell', 'spells'])) return []
  const query = ctx.query(120)
  if (ctx.hasAny(['named', 'called']) && query.length > 0) {
    return [{ tool: 'eql_builds_spell', args: { idOrName: query }, entity: query }]
  }
  const cls = ctx.classes[0]
  const args: Record<string, unknown> = { query }
  if (cls) args.classId = cls.id
  if (query.length === 0) return []
  return [{ tool: 'eql_builds_spell_search', args, entity: query }]
}

const AA_CATEGORY_WORDS = ['general', 'archetype', 'special'] as const

function abilitiesRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['aa', 'aas', 'ability', 'abilities', 'alternate', 'clicky', 'clickies'])) return []
  const query = ctx.query(120)
  if (ctx.hasAny(['named', 'called']) && query.length > 0) {
    return [{ tool: 'eql_builds_ability', args: { id: query }, entity: query }]
  }
  const category = AA_CATEGORY_WORDS.find((word) => ctx.has(word))
  const enumerating = ctx.hasAny(['list', 'all', 'every', 'category', 'categories'])
  if (category || enumerating || query.length === 0) {
    const args: Record<string, unknown> = {}
    if (category) args.category = category
    if (ctx.has('activated')) args.activatedOnly = true
    return [{ tool: 'eql_builds_abilities', args, entity: category ?? null }]
  }
  const cls = ctx.classes[0]
  const args: Record<string, unknown> = { query }
  if (cls) args.classId = cls.id
  return [{ tool: 'eql_builds_ability_search', args, entity: query }]
}

function classesRule(ctx: RouteContext): ToolRequest[] {
  if (!ctx.hasAny(['class', 'classes'])) return []
  const cls = ctx.classes[0]
  if (cls) return [{ tool: 'eql_builds_class', args: { id: cls.id }, entity: cls.name }]
  return [{ tool: 'eql_builds_classes', args: {}, entity: null }]
}

export const DOMAIN_RULES: readonly DomainRule[] = [
  provenanceRule,
  modesRule,
  combosRule,
  zonesRule,
  commandsRule,
  racesRule,
  skillsRule,
  spellsRule,
  abilitiesRule,
  classesRule,
]

export function routeQuestion(question: string): ToolRequest[] {
  const ctx = buildContext(question)
  const seen = new Set<string>()
  const requests: ToolRequest[] = []
  for (const rule of DOMAIN_RULES) {
    for (const request of rule(ctx)) {
      const key = `${request.tool}:${JSON.stringify(request.args)}`
      if (seen.has(key)) continue
      seen.add(key)
      requests.push(request)
    }
  }
  return requests.slice(0, MAX_REQUESTS_PER_QUESTION)
}