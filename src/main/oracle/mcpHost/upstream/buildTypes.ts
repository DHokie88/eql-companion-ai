// Derived from ArtSabintsev/everquest-legends-mcp v1.13.6 (MIT; see LICENSE).
// Offline subset: data loader replaced with EQO-verified in-memory snapshot.
export interface EqlBuildsManifest {
  source: string;
  sourceUrl: string;
  bundleUrls: string[];
  bundleSha256: string;
  extractorVersion: number;
  extractedAt: string;
  wikiRevisionId: number | null;
  wikiRevisionTimestamp: string | null;
  counts: Record<string, number>;
}

export interface EqlBuildsMeta {
  apiUrl: string;
  comment: string;
  pageId: number;
  parentId: number;
  revisionId: number;
  timestamp: string;
  title: string;
  url: string;
  user: string;
  rowCount: number;
  uniqueAbilityCount: number;
}

export interface EqlBuildsRace {
  description: string;
  initialAbility: string;
  racialTraits: unknown[];
}

export interface EqlBuildsInactiveRace {
  id: string;
  name: string;
  description: string;
  initialAbility: string;
  racialTraits: unknown[];
  status: string;
}

export interface EqlBuildsAbility {
  category: string;
  classes: string[];
  costLabel: string;
  costStatus: string;
  dbstrId: number;
  description: string;
  group: string;
  id: string;
  isActivated: boolean;
  isAutoGranted: boolean;
  maxRank: number;
  name: string;
  rankCosts: (number | null)[];
  rankSpells: unknown[];
  requirements: unknown[];
  sourceRevisionId: number;
  wikiName: string;
}

export interface EqlBuildsSpell {
  id: number;
  name: string;
  iconId: number;
  level: number;
  description: string;
  resolvedDescription: string;
  manaCost: number;
  range: number;
  castTime: string;
  recastTimeMs: number;
  durationTicks: number;
  duration: string;
  skill: string;
  targetTypeId: number;
  effects: Record<string, unknown>[];
  messages: string[];
}

export interface EqlBuildsSkill {
  id: number;
  name: string;
  trainedAt: number;
  cap: number;
  description: string;
}

export interface EqlBuildsClass {
  armor: string[];
  alternateAbilityList: EqlBuildsAbility[];
  description: string;
  spellList: EqlBuildsSpell[];
  skillList: EqlBuildsSkill[];
}

export interface EqlBuildsMode {
  id: string;
  name: string;
  message: string;
  description: string;
}

