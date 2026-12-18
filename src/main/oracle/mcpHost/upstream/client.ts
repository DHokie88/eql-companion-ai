// Derived from ArtSabintsev/everquest-legends-mcp v1.13.6 (MIT; see LICENSE).
// Offline subset: data loader replaced with EQO-verified in-memory snapshot.
import { scoreText } from './text'
import { loadSnapshot } from '../snapshot'
const WIKI_DATA_DIR = 'eql-wiki'
const load = (name: string, folder = 'eql-client') => loadSnapshot(`${folder}/${name}`)
export const EQL_CLIENT_DISCLAIMER =
  "Reference text extracted directly from a local EverQuest Legends client install (slash commands, race/model table, manual supplement, zone maps, storylines). This is game client data, not curated Daybreak documentation; the manual supplement in particular carries legacy EverQuest text that predates Legends. For playable-race and class build detail, prefer the eql_builds_* tools.";

export const EQL_COMMANDS_DISCLAIMER =
  "Slash-command reference blended from two sources: the community-maintained EQL Wiki (https://eqlwiki.com/Commands, source: \"wiki\") and text bundled with a local EverQuest Legends client install (everquest_manual.txt, source: \"client-manual\"). The client manual ships legacy classic-EverQuest copy that is not maintained for EQL and can be stale or missing commands entirely (e.g. /bandolier); the wiki is community-kept-current. Where both document a command, both entries are returned, tagged by source, rather than one overwriting the other — check the source field and prefer wiki entries when they disagree.";

export const EQL_ZONES_NOTE =
  "Raw client-shipped map inventory, NOT EverQuest Legends' confirmed zone list: the client inherits map files from classic EverQuest — including expansion zones that do not exist in EQL — alongside EQL's own custom zones. Zones with a classicExpansionHint match well-known classic expansion zone codes and are almost certainly not part of EQL; unhinted zones are likelier EQL content but still need confirmation from EQL-specific sources (wiki, official pages).";

export interface EqlClientCommand {
  command: string;
  aliases: string[];
  syntax: string;
  description: string;
}

export type EqlCommandSource = "wiki" | "client-manual";

export type EqlCommand = EqlClientCommand & { source: EqlCommandSource };

export interface EqlWikiCommandsManifest {
  source: string;
  sourceUrl: string;
  sourceNote: string;
  extractorVersion: number;
  extractedAt: string;
  wikiPageId: number;
  wikiRevisionId: number | null;
  counts: Record<string, number>;
}

export interface EqlClientRaceModel {
  gender: string;
  tag: string;
  size: number;
}

export interface EqlClientRace {
  id: number;
  name: string;
  plural: string | null;
  size: number;
  models: EqlClientRaceModel[];
}

export interface EqlClientPoi {
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface EqlClientZone {
  zone: string;
  layers: number;
  poiCount: number;
  /** Set when the zone shortname matches a well-known classic-EverQuest expansion zone code. */
  classicExpansionHint: string | null;
  pois: EqlClientPoi[];
}

export interface EqlClientSourceFile {
  name: string;
  bytes: number;
  modifiedAt: string;
  sha256: string;
}

export interface EqlClientManifest {
  source: string;
  sourceNote: string;
  extractorVersion: number;
  extractedAt: string;
  gameDirName: string;
  sources: EqlClientSourceFile[];
  counts: Record<string, number>;
}

const commands = () => load("commands.json") as EqlClientCommand[]
const races = () => load("races.json") as EqlClientRace[]
const zones = () => load("zones.json") as EqlClientZone[]
const manifest = () => load("manifest.json") as EqlClientManifest
const wikiCommands = () => load("commands.json", WIKI_DATA_DIR) as EqlClientCommand[]
const wikiCommandsManifest = () => load("manifest.json", WIKI_DATA_DIR) as EqlWikiCommandsManifest

// Both the client manual and the EQL Wiki document slash commands, and they
// drift: the manual is legacy classic-EQ copy bundled with the client and
// unmaintained for EQL specifically, while the wiki is community-kept-current
// (see EQL_COMMANDS_DISCLAIMER). Rather than picking one as authoritative and
// discarding the other, every lookup searches the union, tagged by source, so
// a caller can see both and judge for themselves when they disagree.
function allCommands(): EqlCommand[] {
  return [
    ...wikiCommands().map((command) => ({ ...command, source: "wiki" as const })),
    ...commands().map((command) => ({ ...command, source: "client-manual" as const }))
  ];
}

export function getEqlClientProvenance(): {
  disclaimer: string;
  manifest: EqlClientManifest;
  commandsWiki: EqlWikiCommandsManifest;
} {
  return { disclaimer: EQL_CLIENT_DISCLAIMER, manifest: manifest(), commandsWiki: wikiCommandsManifest() };
}

// --- Slash commands -------------------------------------------------------

// Normalize a user-supplied command to the stored form: lowercase, leading `/`.
function normalizeCommand(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function searchEqlClientCommands(
  query: string,
  options: { limit?: number } = {}
): { query: string; results: EqlCommand[]; disclaimer: string } {
  const limit = options.limit ?? 15;
  const results = allCommands()
    .map((command) => ({
      command,
      // Weight the command token and syntax over the prose description.
      score: scoreText(
        `${command.command} ${command.command} ${command.aliases.join(" ")} ${command.syntax} ${command.description}`,
        query
      )
    }))
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.command.command.localeCompare(b.command.command) ||
        // Same command, same score, different source (manual vs wiki):
        // surface the wiki's current entry first.
        Number(b.command.source === "wiki") - Number(a.command.source === "wiki")
    )
    .slice(0, limit)
    .map((entry) => entry.command);
  return { query, results, disclaimer: EQL_COMMANDS_DISCLAIMER };
}

// Look up every documented form of a slash command by name or alias. The
// manual lists many commands in several forms (e.g. /who, /who all, /who
// <mask>), and the wiki independently documents its own current form, so this
// returns all matching entries (from both sources, tagged) rather than a
// single row.
export function getEqlClientCommand(name: string): {
  command: string;
  entries: EqlCommand[];
  disclaimer: string;
} | undefined {
  const key = normalizeCommand(name);
  const entries = allCommands().filter(
    (command) => command.command === key || command.aliases.includes(key)
  );
  if (entries.length === 0) {
    return undefined;
  }
  return { command: key, entries, disclaimer: EQL_COMMANDS_DISCLAIMER };
}

// --- Race / model table ---------------------------------------------------

export function searchEqlClientRaces(
  query: string,
  options: { limit?: number } = {}
): { query: string; results: EqlClientRace[]; disclaimer: string } {
  const limit = options.limit ?? 20;
  const results = races()
    .map((race) => ({
      race,
      score: scoreText(
        `${race.name} ${race.name} ${race.plural ?? ""} ${race.models.map((m) => m.tag).join(" ")}`,
        query
      )
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.race.id - b.race.id)
    .slice(0, limit)
    .map((entry) => entry.race);
  return { query, results, disclaimer: EQL_CLIENT_DISCLAIMER };
}

// Resolve a race by numeric RaceID or by name. A name can match several RaceIDs
// (a playable race and its NPC-model variants share a name), so name lookups
// return every match; an id lookup returns the single row.
export function getEqlClientRace(idOrName: string | number): {
  query: string;
  matches: EqlClientRace[];
  disclaimer: string;
} | undefined {
  const numericId = typeof idOrName === "number" ? idOrName : Number(idOrName.trim());
  const nameKey = typeof idOrName === "string" ? idOrName.trim().toLowerCase() : "";
  const all = races();

  let matches: EqlClientRace[];
  if (Number.isInteger(numericId) && String(idOrName).trim() !== "") {
    matches = all.filter((race) => race.id === numericId);
  } else {
    matches = all.filter((race) => race.name.toLowerCase() === nameKey);
  }
  if (matches.length === 0) {
    return undefined;
  }
  return { query: String(idOrName), matches, disclaimer: EQL_CLIENT_DISCLAIMER };
}

export function listEqlClientRaces(options: { limit?: number } = {}): {
  count: number;
  races: { id: number; name: string; tags: string[]; size: number }[];
  disclaimer: string;
} {
  const all = races();
  const limit = options.limit ?? all.length;
  const list = all.slice(0, limit).map((race) => ({
    id: race.id,
    name: race.name,
    tags: race.models.map((m) => m.tag),
    size: race.size
  }));
  return { count: all.length, races: list, disclaimer: EQL_CLIENT_DISCLAIMER };
}
// --- Zones + points of interest --------------------------------------------

// List (or filter) the zones shipped in the client's map files. A query matches
// zone keys and POI labels, so "where is Pottery" style lookups surface the
// zones that contain a matching point of interest.
export function listEqlClientZones(options: { query?: string; limit?: number } = {}): {
  /** Total zones (no query) or total matches (with query) before the limit. */
  total: number;
  returned: number;
  zones: { zone: string; layers: number; poiCount: number; matchingPois?: EqlClientPoi[] }[];
  note: string;
} {
  const all = zones();
  const query = options.query?.trim();
  if (!query) {
    const limit = options.limit ?? all.length;
    const returned = all.slice(0, limit).map(({ pois: _pois, ...zone }) => zone);
    return { total: all.length, returned: returned.length, zones: returned, note: EQL_ZONES_NOTE };
  }

  const limit = options.limit ?? 20;
  const scored = all
    .map((zone) => {
      const matchingPois = zone.pois.filter((poi) => scoreText(poi.label, query) > 0);
      const score = scoreText(`${zone.zone} ${zone.zone}`, query) + matchingPois.length;
      return { zone, matchingPois, score };
    })
    .filter((entry) => entry.score > 0)
    // Genuine-EQL-first: zones matching classic expansion codes rank after
    // unhinted zones regardless of score, then by score.
    .sort(
      (a, b) =>
        Number(a.zone.classicExpansionHint !== null) - Number(b.zone.classicExpansionHint !== null) ||
        b.score - a.score ||
        a.zone.zone.localeCompare(b.zone.zone)
    );

  const limited = scored.slice(0, limit);
  return {
    total: scored.length,
    returned: limited.length,
    zones: limited.map((entry) => ({
      zone: entry.zone.zone,
      layers: entry.zone.layers,
      poiCount: entry.zone.poiCount,
      classicExpansionHint: entry.zone.classicExpansionHint,
      ...(entry.matchingPois.length > 0 ? { matchingPois: entry.matchingPois.slice(0, 25) } : {})
    })),
    note: EQL_ZONES_NOTE
  };
}

// Exact key match only: a substring fallback would silently resolve "west" to
// an arbitrary alphabetical zone. Near-misses are returned as suggestions.
export function getEqlClientZone(zoneKey: string):
  | { found: true; zone: EqlClientZone; note: string }
  | { found: false; suggestions: string[] } {
  const key = zoneKey.trim().toLowerCase();
  const all = zones();
  const zone = all.find((z) => z.zone === key);
  if (zone) {
    return { found: true, zone, note: EQL_ZONES_NOTE };
  }
  const suggestions = all.filter((z) => z.zone.includes(key)).map((z) => z.zone);
  return { found: false, suggestions };
}

