// Evidence records: plain data, deterministic content-keyed ids. The id is a
// SHA-256 over (tool, args, bounded text) - the same inputs always yield the
// same id and different content never collides by accident. No Date.now, no
// Math.random, no module counter: those would make ids churn between runs.

import { createHash } from 'node:crypto'
import { ATTRIBUTION, UPSTREAM, truncateText } from './snapshot'
import type { McpEvidenceRecord, ToolRequest } from './types'

export function evidenceId(tool: string, args: Record<string, unknown>, text: string): string {
  const digest = createHash('sha256').update(JSON.stringify([tool, args, text])).digest('hex')
  return `eqlmcp-${digest.slice(0, 16)}`
}

/** Titles mirror the upstream tools' own `title` fields (server.ts, pinned commit). */
const TOOL_TITLES: Record<string, string> = {
  eql_class_combos: 'EQL class combinations',
  eql_builds_classes: 'EQL builds classes',
  eql_builds_class: 'EQL builds class',
  eql_builds_skills: 'EQL builds skills',
  eql_builds_spell: 'EQL builds spell',
  eql_builds_spell_search: 'EQL builds spell search',
  eql_builds_abilities: 'EQL builds AA catalog',
  eql_builds_ability: 'EQL builds AA',
  eql_builds_ability_search: 'EQL builds AA search',
  eql_builds_races: 'EQL builds races',
  eql_builds_race: 'EQL builds race',
  eql_builds_modes: 'EQL builds modes',
  eql_builds_provenance: 'EQL builds provenance',
  eql_client_command: 'EQL client command',
  eql_client_command_search: 'EQL client command search',
  eql_client_zones: 'EQL client zones',
  eql_client_zone: 'EQL client zone',
  eql_client_races: 'EQL client races',
  eql_client_race: 'EQL client race',
}

export function buildEvidenceRecord(
  request: ToolRequest,
  text: string,
  malformed: boolean,
): McpEvidenceRecord {
  const bounded = truncateText(text)
  const base = TOOL_TITLES[request.tool] ?? request.tool
  const entity = request.entity ? ` - ${request.entity}` : ''
  const suffix = malformed ? ' (unparsed response)' : ''
  return {
    kind: 'client',
    title: `${base}${entity}${suffix}`,
    text: bounded,
    attribution: ATTRIBUTION,
    date: UPSTREAM.snapshotIsoDate,
    url: UPSTREAM.url,
    id: evidenceId(request.tool, request.args, bounded),
  }
}