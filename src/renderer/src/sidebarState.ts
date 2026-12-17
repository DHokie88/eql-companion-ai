import type { View } from './appViews'

export const SECTIONS = [
  { id: 'live', label: 'LIVE TOOLS', views: ['alerts', 'buffs', 'combat', 'timers'] },
  { id: 'character', label: 'CHARACTER', views: ['aa', 'levelguide', 'leveling', 'races', 'spells'] },
  { id: 'items', label: 'ITEMS & GEAR', views: ['bazaar', 'gear', 'items', 'loot', 'motes', 'zoneloot'] },
  { id: 'quests', label: 'QUESTS', views: ['quests', 'epics', 'posky'] },
  { id: 'world', label: 'WORLD', views: ['maps', 'mobs', 'bosses', 'travel'] },
] as const satisfies readonly { id: string; label: string; views: readonly View[] }[]
type SectionId = typeof SECTIONS[number]['id']
export interface SidebarState { favorites: View[]; expanded: Record<SectionId, boolean> }
export const SIDEBAR_KEY = 'eq.sidebar.v1'
const eligible: readonly string[] = SECTIONS.flatMap((section) => [...section.views])
function parseFavorites(value: unknown): View[] {
  const favorites: View[] = []
  if (Array.isArray(value)) for (const id of value) {
    if (typeof id === 'string' && eligible.includes(id) && !favorites.includes(id as View) && favorites.length < 3) favorites.push(id as View)
  }
  return favorites
}
export function parseSidebar(raw: string | null): SidebarState {
  let value: { favorites?: unknown; expanded?: unknown } = {}
  try { const parsed: unknown = raw ? JSON.parse(raw) : {}; if (parsed && typeof parsed === 'object') value = parsed } catch { /* defaults */ }
  const favorites = parseFavorites(value.favorites)
  const stored = value.expanded && typeof value.expanded === 'object' ? value.expanded as Record<string, unknown> : {}
  const expanded = Object.fromEntries(SECTIONS.map(({ id }) => [id, typeof stored[id] === 'boolean' ? stored[id] : true])) as Record<SectionId, boolean>
  return { favorites, expanded }
}
export function loadSidebar(): SidebarState {
  try { return parseSidebar(localStorage.getItem(SIDEBAR_KEY)) } catch { return parseSidebar(null) }
}
export function saveSidebar(state: SidebarState): void {
  try { localStorage.setItem(SIDEBAR_KEY, JSON.stringify(state)) } catch { /* storage unavailable */ }
}
export function toggleFavorite(state: SidebarState, id: View): SidebarState {
  if (!eligible.includes(id)) return state
  if (state.favorites.includes(id)) return { ...state, favorites: state.favorites.filter((favorite) => favorite !== id) }
  if (state.favorites.length >= 3) return state
  return { ...state, favorites: [...state.favorites, id] }
}
export function toggleSection(state: SidebarState, id: SectionId): SidebarState {
  return { ...state, expanded: { ...state.expanded, [id]: !state.expanded[id] } }
}
