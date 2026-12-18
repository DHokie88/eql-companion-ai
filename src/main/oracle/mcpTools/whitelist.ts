// The EXACT EQO-verified offline whitelist (19 tools), verified against upstream
// server.ts at the pinned commit. Everything else upstream serves (manual
// search/section, storylines, press, transcript, youtube, sources, companion)
// is refused: this adapter is offline-reference only - no lore, no spawning,
// no network tools of its own.
//
// THE TRAP: eql_builds_skill (SINGULAR) is not whitelisted - only the plural
// eql_builds_skills. The rejected Run 820 shipped the singular; it is refused.

export const MCP_TOOL_WHITELIST: readonly string[] = Object.freeze([
  'eql_class_combos',
  'eql_builds_classes',
  'eql_builds_class',
  'eql_builds_skills',
  'eql_builds_spell',
  'eql_builds_spell_search',
  'eql_builds_abilities',
  'eql_builds_ability',
  'eql_builds_ability_search',
  'eql_builds_races',
  'eql_builds_race',
  'eql_builds_modes',
  'eql_builds_provenance',
  'eql_client_command',
  'eql_client_command_search',
  'eql_client_zones',
  'eql_client_zone',
  'eql_client_races',
  'eql_client_race',
])

const WHITELISTED = new Set(MCP_TOOL_WHITELIST)

export function isWhitelistedTool(tool: string): boolean {
  return WHITELISTED.has(tool)
}