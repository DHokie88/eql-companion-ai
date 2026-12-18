// classify.ts — filename + directory context to a format class. Pure, and the ONLY place a
// file's class is decided.
//
// THE LAW HERE IS THE REGISTRY'S: no format is ever guessed. A file is only sorted into a class
// when its name shape is knowledge this repo already holds — the `/outputfile` naming rules and
// the verified client-file list come from committed sources (shared/outputs/kinds.ts and the
// gameFileHealth reader set), plus the lane's own VERIFIED dump shapes below — never from a
// plausible-looking extension. Everything else is 'other': counted, never parsed.

import { OUTPUT_KINDS, isOutputFileName } from '../../../shared/outputs/kinds'
import type { GameFileFormat } from './types'

/** Client files whose names are MEASURED knowledge (the gameFileHealth reader set). */
const CLIENT_DATA_EXACT = new Set([
  'spells_us.txt',
  'dbstr_us.txt',
  'globalload.txt',
  'equi_animations.xml'
])

/** The character-model archives' extension, also measured knowledge. */
const CLIENT_DATA_EXTS = ['.s3d']

const CHARACTER_LOG_RE = /^eqlog_.+\.txt$/

/**
 * The lane's VERIFIED dump shapes (EQO's sanitized samples, board comment 2026-12-17): a token
 * prefix then the suffix. The tokenized Spellbook/Factions forms already classify as outputDump
 * through the registry's endsWith rule; these two suffixes are the lane's own verified knowledge
 * so the files get LISTED (and thus reach the family readers) instead of falling into 'other'.
 * Classification is counting-level; the readers in verifiedDumps.ts gate on the exact schema.
 * NB 'MissingSpells' is the game's camelCase spelling — the suffix has NO inner hyphen.
 */
const VERIFIED_DUMP_SUFFIXES = ['-missingspells.txt', '-recipes.txt']

export interface ClassifyContext {
  /** The file sits in the directory the game spells 'Logs'. */
  logsDir: boolean
  /** The file sits under the Maps pack root ('maps'). */
  mapsDir: boolean
}

export function classifyRootFile(name: string, ctx: ClassifyContext): GameFileFormat {
  const lower = name.toLowerCase()
  if (ctx.logsDir && CHARACTER_LOG_RE.test(lower)) return 'characterLog'
  if (ctx.mapsDir && lower.endsWith('.txt')) return 'map'
  if (OUTPUT_KINDS.some((def) => isOutputFileName(def, name))) return 'outputDump'
  if (VERIFIED_DUMP_SUFFIXES.some((suffix) => lower.endsWith(suffix))) return 'outputDump'
  if (lower.endsWith('.ini')) return 'ini'
  if (CLIENT_DATA_EXACT.has(lower) || CLIENT_DATA_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'clientData'
  }
  return 'other'
}