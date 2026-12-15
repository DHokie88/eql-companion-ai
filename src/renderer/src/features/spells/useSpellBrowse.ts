import { useCallback, useEffect } from 'react'
import type { SpellBrowseSort, SpellBrowseType, SpellClass, SpellMetric, SpellSearchQuery } from '@shared/spellLibrary'
import type { SpellEvaluationOptions } from '@shared/spellModifiers'
import { useLibraryQuery } from './useLibraryQuery'
import { useSearchText } from './useSearchText'
import { useSpellSort } from './SpellTableControls'
import { useSpellPageReset, useSpellWorkspaceState } from './spellWorkspace'
import type { SpellAnalysisOptions, SpellRankingCategory } from '@shared/spellAnalysis'
import { browseColumns, DEFAULT_BROWSE_COLUMNS, hideUniformTypeColumn, type BrowseDisplayField, type CategoryDisplay } from './spellBrowseColumns'
import { effectiveBrowseMax } from './spellLevelRange'
import { filterColumnPreset, useSpellColumnSelection } from './spellColumnPresets'
import type { SpellListScope } from './useSpellViewState'

export interface BrowseFilters {
  text: string; min: string; max: string | null; category: string; subcategory: string; effect: string
  type: SpellBrowseType | ''; polarity: 'beneficial' | 'detrimental' | ''; mana: 'free' | 'cost' | ''
  hpFilter: SpellMetric | ''
}
export function defaultBrowseFilters(): BrowseFilters { return { text: '', min: '0', max: null, category: '', subcategory: '', effect: '', type: '', polarity: '', mana: '', hpFilter: '' } }
function typeMetric(type: BrowseFilters['type']): SpellMetric | null {
  if (type === 'heal' || type === 'hot') return 'healing'
  return type === 'dd' || type === 'dot' || type === 'rain' || type.startsWith('aoe') ? 'damage' : null
}
function browseType(type: BrowseFilters['type']): SpellBrowseType | undefined {
  return type.startsWith('aoe') ? 'aoe' : type || undefined
}
function adjustCategorySort(sort: { field: SpellBrowseSort; direction: 'asc' | 'desc'; selectSort: (field: SpellBrowseSort, direction: 'asc' | 'desc') => void }, category: string | null, subcategory: string | null): void {
  const next = category && subcategory && ['category', 'subcategory'].includes(sort.field) ? { field: 'name' as const, direction: 'asc' as const }
    : category && sort.field === 'category' ? { field: 'subcategory' as const, direction: sort.direction }
      : !category && sort.field === 'subcategory' ? { field: 'category' as const, direction: sort.direction }
        : null
  if (!next || (sort.field === next.field && sort.direction === next.direction)) return
  sort.selectSort(next.field, next.direction)
}
export function browseFilterError(filters: BrowseFilters, maximum: string): string | null {
  const levels = [filters.min, maximum].filter((value) => value !== '')
  if (levels.some((value) => !/^\d+$/.test(value) || Number(value) < 0 || Number(value) > 255)) return 'Spell levels must be whole numbers from 0 to 255.'
  if (filters.min && maximum && Number(filters.min) > Number(maximum)) return 'Minimum spell level must not exceed maximum spell level.'
  if (filters.effect && (!/^\d+$/.test(filters.effect) || Number(filters.effect) > 100000)) return 'Effect must be a whole SPA number from 0 to 100000.'
  return null
}
export function browseCategory(filters: BrowseFilters, data?: import('@shared/spellLibrary').SpellSearchResult | null): string {
  const categories = data?.matchingCategories?.filter(Boolean) ?? []
  if (!filters.category && filters.type === 'dd') return 'Direct Damage'
  if (!filters.category && filters.type === 'dot') return 'Damage Over Time'
  return filters.category || ((filters.type || filters.hpFilter) && categories.length === 1 ? categories[0] : '')
}
function useVisibleSort(input: {
  sort: ReturnType<typeof useSpellSort<SpellBrowseSort>>; fields: BrowseDisplayField[]; category: string; subcategory: string; automatic: boolean
}): void {
  const { sort, fields, category, subcategory, automatic } = input
  const { field: sortField, direction: sortDirection, selectSort: chooseSort } = sort
  useEffect(() => {
    if (automatic) adjustCategorySort({ field: sortField, direction: sortDirection, selectSort: chooseSort }, category, subcategory)
  }, [category, subcategory, sortField, sortDirection, chooseSort, automatic])
  const visible = fields.includes(sortField) || (automatic && ['category', 'subcategory'].includes(sortField))
  useEffect(() => {
    if (!visible && sortField !== 'name') chooseSort('name', 'asc')
  }, [visible, sortField, chooseSort])
}

const DOT_BROWSE_COLUMNS: typeof DEFAULT_BROWSE_COLUMNS = [...DEFAULT_BROWSE_COLUMNS, 'damagePerTick']
function defaultColumns(type: string) { return type === 'dot' ? DOT_BROWSE_COLUMNS : DEFAULT_BROWSE_COLUMNS }

export function useSpellBrowse({ list, classes, level, autoMax, allSpells, evaluation, selected, analysis, bestInLine = false, enabled = true }: {
  list: SpellListScope
  classes: SpellClass[]; level: number; autoMax: number; allSpells: boolean; evaluation: SpellEvaluationOptions; selected: number[]; analysis?: SpellAnalysisOptions; bestInLine?: boolean; enabled?: boolean
}) {
  const [filters, setFilters] = useSpellWorkspaceState('browse-filters', defaultBrowseFilters())
  const { expansion, page, setPage } = list
  const sort = useSpellSort<SpellBrowseSort>('efficiency', 'desc', 'id')
  const [group, setGroup] = useSpellWorkspaceState<NonNullable<SpellSearchQuery['group']>>('browse-group', 'all')
  const [metric, setMetric] = useSpellWorkspaceState<SpellMetric>('browse-metric', 'damage')
  const columnSelection = useSpellColumnSelection('browse-visible-columns', { view: 'browse', baseline: defaultColumns(filters.type), inferred: filterColumnPreset(filters) })
  const { columns } = columnSelection
  const queryText = useSearchText(filters.text)
  const includeEffects = columns.includes('spa')
  const { min, category, subcategory, effect, type, polarity, hpFilter } = filters
  const maximum = filters.max === null || filters.max === '' ? String(effectiveBrowseMax(autoMax, min)) : filters.max
  const invalid = browseFilterError(filters, maximum)
  const classKey = classes.join(','), selectedKey = sort.field === 'selected' ? selected.join(',') : ''
  useSpellPageReset(`${classKey}:${level}:${allSpells}:${sort.field}:${sort.direction}:${group}:${metric}:${bestInLine}:${min}:${maximum}`, setPage)
  const load = useCallback(() => {
    if (invalid) return Promise.reject(new Error(invalid))
    const query: SpellSearchQuery = { text: queryText, classes: classKey ? classKey.split(',') as SpellClass[] : [], level, allSpells, allLevels: true, expansion,
      minLevel: min === '' ? 0 : Number(min), maxLevel: maximum === '' ? undefined : Number(maximum),
      category: category || undefined, subcategory: subcategory || undefined, effect: effect === '' ? undefined : Number(effect),
      type: browseType(type), polarity: polarity || undefined, hpFilter: hpFilter || undefined, bestInLine, group, metric, includeHighlights: false,
      browseRank: true, includeEffects,
      sortBy: sort.field, direction: sort.direction, selectedIds: selectedKey ? selectedKey.split(',').map(Number) : [], page, pageSize: 40, evaluation: { ...evaluation, rankOnly: true }, analysis }
    return window.eq.spellLibrary.search(query)
  }, [queryText, classKey, level, allSpells, expansion, min, category, subcategory, effect, type, polarity, hpFilter, bestInLine, maximum, sort.field, sort.direction, selectedKey, page, evaluation, invalid, analysis, group, metric, includeEffects])
  const result = useLibraryQuery(load, undefined, enabled)
  const automatic = columnSelection.preset === 'default' || columnSelection.preset === 'auto'
  const activeCategory = browseCategory(filters, result.data)
  const display: CategoryDisplay = !automatic || !activeCategory ? 'both' : subcategory ? 'none' : 'subcategory'
  const uniformType = automatic && hideUniformTypeColumn(type, result.data?.matchingTypes)
  const fields = browseColumns(metric, display, columns, { uniformType }).map((column) => column.field)
  useVisibleSort({ sort, fields, category: activeCategory, subcategory, automatic })
  const change = <K extends keyof BrowseFilters>(key: K, value: BrowseFilters[K]): void => {
    const category = key === 'category' ? value : filters.category
    const subcategory = key === 'category' ? '' : key === 'subcategory' ? value : filters.subcategory
    if (automatic) adjustCategorySort(sort, category, subcategory)
    const newMetric = key === 'hpFilter' && value ? value as SpellMetric : key === 'type' ? typeMetric(value as BrowseFilters['type']) : null
    if (newMetric) setMetric(newMetric)
    setFilters((current) => ({ ...current, [key]: value, ...(key === 'category' ? { subcategory: '' } : {}), ...(key === 'type' ? { hpFilter: '' } : key === 'hpFilter' ? { type: '' } : {}) })); setPage(1)
  }
  const reset = (): void => { setFilters(defaultBrowseFilters()); setPage(1); if (sort.field === 'subcategory') sort.selectSort('category', sort.direction) }
  const selectSort = sort.selectSort
  const focusCategory = useCallback((category: SpellRankingCategory): void => {
    setFilters((current) => ({ ...current, type: category, hpFilter: '' })); setMetric(typeMetric(category) ?? 'damage')
    setGroup('ranked'); selectSort('efficiency', 'desc'); setPage(1)
  }, [setFilters, setMetric, setGroup, selectSort, setPage])
  return { ...result, ...columnSelection, filters, maximum, change, reset, page, setPage, sort, invalid, group, setGroup, metric, setMetric, bestInLine, focusCategory, display, uniformType }
}
