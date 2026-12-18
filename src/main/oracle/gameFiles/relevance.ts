// relevance.ts — the cheap gate. `gameFileEvidence` must cost NOTHING on an irrelevant question:
// no filesystem, no store, one tokenization. A question is relevant when at least one of its
// content terms is in this lane's vocabulary — game files, the install root, the directories the
// walk classifies, or the `/outputfile` kinds the registry names.
//
// The vocabulary deliberately EXCLUDES broad words ('spells', 'items', 'loot' alone is kept
// because loot filters are this lane's, but 'spell' questions belong to the spell sources), so a
// gameplay question never triggers an inventory walk.

import { terms } from '../search'

const RELEVANT_TERMS = new Set<string>([
  'game', 'games', 'file', 'files', 'install', 'installed', 'installation', 'root',
  'directory', 'dir', 'folder', 'client', 'eqgame', 'maps', 'map', 'loot', 'filter', 'filters',
  'loadout', 'loadouts', 'ini', 'eqclient', 'outputfile', 'dump', 'dumps', 'spellbook',
  'factions', 'achievements', 'inventory', 'guild', 'raid', 'alternateadv', 'logs', 'log',
  'eqlog', 'freshness', 's3d', 'dbstr', 'globalload', 'missing',
  // The verified dump families' own words (EQO's samples, 2026-12-17): narrow on purpose —
  // 'combat' and 'settings' stay out because gameplay questions wear those clothes.
  'recipes', 'blacksmithing', 'tradeskill', 'userdata'
])

export function isGameFileQuestion(question: string): boolean {
  return terms(question).some((term) => RELEVANT_TERMS.has(term))
}