// Derived from ArtSabintsev/everquest-legends-mcp v1.13.6 (MIT; see LICENSE).
// Offline subset: data loader replaced with EQO-verified in-memory snapshot.
import type { EqlBuildsManifest, EqlBuildsMeta, EqlBuildsRace, EqlBuildsInactiveRace, EqlBuildsAbility, EqlBuildsSpell, EqlBuildsSkill, EqlBuildsClass, EqlBuildsMode } from './buildTypes'
import { loadSnapshot } from '../snapshot'
import { scoreText, truncateText } from './text'
const load = (name: string) => loadSnapshot(`eqlbuilds/${name}`)
export const EQLBUILDS_DISCLAIMER =
  "Data extracted from the eqlbuilds.com build planner (an unofficial community tool). Values are derived from EQL Legends client files and a vendored EQL Wiki Alternate Advancement snapshot; treat as community reference, not official Daybreak documentation.";

const races = () => load("races.json") as Record<string, EqlBuildsRace>
const inactiveRaces = () => load("races-inactive.json") as EqlBuildsInactiveRace[]
const classes = () => load("classes.json") as Record<string, EqlBuildsClass>
const generalAbilities = () => load("general-abilities.json") as EqlBuildsAbility[]
const stances = () => load("stances.json") as EqlBuildsMode[]
const invocations = () => load("invocations.json") as EqlBuildsMode[]
const notes = () => load("notes.json") as string[]
const meta = () => load("meta.json") as EqlBuildsMeta
const manifest = () => load("manifest.json") as EqlBuildsManifest

// camelCase / lowercase ids (shadowKnight, highElf) -> display names.
export function prettifyId(id: string): string {
  const spaced = id.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function getEqlBuildsProvenance(): {
  disclaimer: string;
  manifest: EqlBuildsManifest;
  wikiSource: EqlBuildsMeta;
  extractionNotes: string[];
} {
  return {
    disclaimer: EQLBUILDS_DISCLAIMER,
    manifest: manifest(),
    wikiSource: meta(),
    extractionNotes: notes()
  };
}

export function listEqlBuildsRaces(includeInactive = false): {
  races: { id: string; name: string; initialAbility: string; description: string }[];
  inactive: { id: string; name: string; status: string }[];
  disclaimer: string;
} {
  const active = Object.entries(races()).map(([id, race]) => ({
    id,
    name: prettifyId(id),
    initialAbility: race.initialAbility,
    description: truncateText(race.description, 280)
  }));
  const inactive =
    includeInactive
      ? inactiveRaces().map((race) => ({ id: race.id, name: race.name, status: race.status }))
      : [];
  return { races: active, inactive, disclaimer: EQLBUILDS_DISCLAIMER };
}

export function getEqlBuildsRace(id: string): (EqlBuildsRace & { id: string; name: string; status?: string }) | undefined {
  const key = id.trim();
  const active = races()[key];
  if (active) {
    return { id: key, name: prettifyId(key), ...active };
  }
  const lower = key.toLowerCase();
  const activeCi = Object.entries(races()).find(([raceId]) => raceId.toLowerCase() === lower);
  if (activeCi) {
    return { id: activeCi[0], name: prettifyId(activeCi[0]), ...activeCi[1] };
  }
  const inactive = inactiveRaces().find((race) => race.id.toLowerCase() === lower);
  if (inactive) {
    const { status, ...rest } = inactive;
    return { ...rest, status };
  }
  return undefined;
}

export function listEqlBuildsClasses(): {
  classes: {
    id: string;
    name: string;
    armor: string[];
    spellCount: number;
    skillCount: number;
    alternateAbilityCount: number;
    description: string;
  }[];
  disclaimer: string;
} {
  const list = Object.entries(classes()).map(([id, cls]) => ({
    id,
    name: prettifyId(id),
    armor: cls.armor,
    spellCount: cls.spellList.length,
    skillCount: cls.skillList.length,
    alternateAbilityCount: cls.alternateAbilityList.length,
    description: truncateText(cls.description ?? "", 280)
  }));
  return { classes: list, disclaimer: EQLBUILDS_DISCLAIMER };
}

export interface ClassDetailOptions {
  includeSpells?: boolean;
  includeSkills?: boolean;
  includeAbilities?: boolean;
}

// Class payloads are large (dozens of spells/AAs each); heavy lists are opt-in so
// a default read stays small. Use the dedicated search tools to query spells/AAs.
export function getEqlBuildsClass(id: string, options: ClassDetailOptions = {}):
  | {
      id: string;
      name: string;
      armor: string[];
      description: string;
      spellCount: number;
      skillCount: number;
      alternateAbilityCount: number;
      spellList?: EqlBuildsSpell[];
      skillList?: EqlBuildsSkill[];
      alternateAbilityList?: EqlBuildsAbility[];
      disclaimer: string;
    }
  | undefined {
  const key = id.trim();
  const all = classes();
  const resolvedId = Object.keys(all).find(c => c.toLowerCase() === key.toLowerCase())
  if (!resolvedId) return undefined
  const found = all[resolvedId]
  return {
    id: resolvedId,
    name: prettifyId(resolvedId),
    armor: found.armor,
    description: found.description ?? "",
    spellCount: found.spellList.length,
    skillCount: found.skillList.length,
    alternateAbilityCount: found.alternateAbilityList.length,
    ...(options.includeSpells ? { spellList: found.spellList } : {}),
    ...(options.includeSkills ? { skillList: found.skillList } : {}),
    ...(options.includeAbilities ? { alternateAbilityList: found.alternateAbilityList } : {}),
    disclaimer: EQLBUILDS_DISCLAIMER
  };
}

export function searchEqlBuildsSpells(
  query: string,
  options: { classId?: string; limit?: number } = {}
): {
  query: string;
  results: (EqlBuildsSpell & { classes: string[] })[];
  disclaimer: string;
} {
  const limit = options.limit ?? 15;
  const classFilter = options.classId?.trim().toLowerCase();
  const byId = new Map<number, EqlBuildsSpell & { classes: Set<string> }>();

  for (const [classId, cls] of Object.entries(classes())) {
    if (classFilter && classId.toLowerCase() !== classFilter) {
      continue;
    }
    for (const spell of cls.spellList) {
      const existing = byId.get(spell.id);
      if (existing) {
        existing.classes.add(classId);
      } else {
        byId.set(spell.id, { ...spell, classes: new Set([classId]) });
      }
    }
  }

  const results = [...byId.values()]
    .map((spell) => ({
      spell,
      score: scoreText(`${spell.name} ${spell.name} ${spell.resolvedDescription} ${spell.skill}`, query)
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.spell.level - b.spell.level)
    .slice(0, limit)
    .map(({ spell }) => ({ ...spell, classes: [...spell.classes].sort() }));

  return { query, results, disclaimer: EQLBUILDS_DISCLAIMER };
}

// Look up a single spell by numeric id or exact/case-insensitive name and report
// every class that learns it, at that class's own level. This surfaces per-class
// level data that searchEqlBuildsSpells collapses away: 235 spells in the current
// snapshot are learned at different levels by different classes, and the search
// tool only reports the class names, not the per-class level.
export function getEqlBuildsSpell(idOrName: string | number):
  | (Omit<EqlBuildsSpell, "level"> & {
      usableBy: { classId: string; name: string; level: number }[];
      classes: string[];
    })
  | undefined {
  const numericId = typeof idOrName === "number" ? idOrName : Number(idOrName.trim());
  const nameKey = typeof idOrName === "string" ? idOrName.trim().toLowerCase() : "";

  let base: EqlBuildsSpell | undefined;
  const usableBy: { classId: string; name: string; level: number }[] = [];

  for (const [classId, cls] of Object.entries(classes())) {
    for (const spell of cls.spellList) {
      const matchesId = Number.isFinite(numericId) && spell.id === numericId;
      const matchesName = nameKey.length > 0 && spell.name.toLowerCase() === nameKey;
      if (matchesId || matchesName) {
        base ??= spell;
        usableBy.push({ classId, name: prettifyId(classId), level: spell.level });
      }
    }
  }

  if (!base) {
    return undefined;
  }

  usableBy.sort((a, b) => a.level - b.level || a.classId.localeCompare(b.classId));
  const { level: _level, ...rest } = base;
  return { ...rest, usableBy, classes: usableBy.map((entry) => entry.classId) };
}

// The full alternate-advancement catalog (general + archetype + class + special)
// lives in general-abilities.json; each class's alternateAbilityList is a subset.
// Read the master catalog so every ability id resolves in one place.
function allAbilitiesById(): Map<string, EqlBuildsAbility> {
  const byId = new Map<string, EqlBuildsAbility>();
  for (const ability of generalAbilities()) {
    byId.set(ability.id, ability);
  }
  for (const cls of Object.values(classes())) {
    for (const ability of cls.alternateAbilityList) {
      if (!byId.has(ability.id)) {
        byId.set(ability.id, ability);
      }
    }
  }
  return byId;
}

export function getEqlBuildsAbility(id: string): EqlBuildsAbility | undefined {
  const key = id.trim();
  const byId = allAbilitiesById();
  const direct = byId.get(key);
  if (direct) {
    return direct;
  }
  const lower = key.toLowerCase();
  for (const [abilityId, ability] of byId) {
    if (abilityId.toLowerCase() === lower || ability.name.toLowerCase() === lower) {
      return ability;
    }
  }
  return undefined;
}

// Enumerate the alternate-advancement catalog without a search query, optionally
// filtered by category, group, class, or activation. Returns a compact shape;
// use getEqlBuildsAbility or eql_builds_ability_search for full per-rank detail.
export function listEqlBuildsAbilities(
  options: { category?: string; group?: string; classId?: string; activatedOnly?: boolean } = {}
): {
  categories: string[];
  count: number;
  abilities: {
    id: string;
    name: string;
    category: string;
    group: string;
    maxRank: number;
    costLabel: string;
    isActivated: boolean;
    isAutoGranted: boolean;
    classCount: number;
  }[];
  disclaimer: string;
} {
  const categoryFilter = options.category?.trim().toLowerCase();
  const groupFilter = options.group?.trim().toLowerCase();
  const classFilter = options.classId?.trim().toLowerCase();
  const all = [...allAbilitiesById().values()];

  const abilities = all
    .filter((ability) => !categoryFilter || ability.category.toLowerCase() === categoryFilter)
    .filter((ability) => !groupFilter || ability.group.toLowerCase() === groupFilter)
    .filter((ability) => !classFilter || ability.classes.some((c) => c.toLowerCase() === classFilter))
    .filter((ability) => !options.activatedOnly || ability.isActivated)
    .map((ability) => ({
      id: ability.id,
      name: ability.name,
      category: ability.category,
      group: ability.group,
      maxRank: ability.maxRank,
      costLabel: ability.costLabel,
      isActivated: ability.isActivated,
      isAutoGranted: ability.isAutoGranted,
      classCount: ability.classes.length
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  const categories = [...new Set(all.map((ability) => ability.category))].sort();
  return { categories, count: abilities.length, abilities, disclaimer: EQLBUILDS_DISCLAIMER };
}

export function searchEqlBuildsAbilities(
  query: string,
  options: { classId?: string; category?: string; limit?: number } = {}
): {
  query: string;
  results: EqlBuildsAbility[];
  disclaimer: string;
} {
  const limit = options.limit ?? 15;
  const classFilter = options.classId?.trim().toLowerCase();
  const categoryFilter = options.category?.trim().toLowerCase();
  const byId = new Map<string, EqlBuildsAbility>();

  const consider = (ability: EqlBuildsAbility) => {
    if (!byId.has(ability.id)) {
      byId.set(ability.id, ability);
    }
  };

  for (const ability of generalAbilities()) {
    consider(ability);
  }
  for (const cls of Object.values(classes())) {
    for (const ability of cls.alternateAbilityList) {
      consider(ability);
    }
  }

  const results = [...byId.values()]
    .filter((ability) => !classFilter || ability.classes.some((c) => c.toLowerCase() === classFilter))
    .filter((ability) => !categoryFilter || ability.category.toLowerCase() === categoryFilter)
    .map((ability) => ({
      ability,
      score: scoreText(`${ability.name} ${ability.name} ${ability.description} ${ability.group}`, query)
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ ability }) => ability);

  return { query, results, disclaimer: EQLBUILDS_DISCLAIMER };
}

export function listEqlBuildsSkills(classId: string): {
  classId: string;
  name: string;
  skills: EqlBuildsSkill[];
  disclaimer: string;
} | undefined {
  const all = classes();
  const resolvedId = all[classId.trim()]
    ? classId.trim()
    : Object.keys(all).find((c) => c.toLowerCase() === classId.trim().toLowerCase());
  if (!resolvedId) {
    return undefined;
  }
  return {
    classId: resolvedId,
    name: prettifyId(resolvedId),
    skills: all[resolvedId].skillList,
    disclaimer: EQLBUILDS_DISCLAIMER
  };
}

export function listEqlBuildsModes(): {
  stances: EqlBuildsMode[];
  invocations: EqlBuildsMode[];
  disclaimer: string;
} {
  return { stances: stances(), invocations: invocations(), disclaimer: EQLBUILDS_DISCLAIMER };
}
