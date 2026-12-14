// resistTableWorker.ts — read and parse the client's `spells_us.txt` OFF the main thread
// (JOS-382). Keep it this small.
//
// WHY A WHOLE THREAD. The file is 38 MB and 73,963 rows; reading and splitting it is a few
// hundred milliseconds of pure CPU with no await inside it, and the thread that would otherwise
// spend them is the one tailing the log (JOS-371: no synchronous multi-MB reads on main). It runs
// for each activated immutable captured revision. The spell-library writer owns the complete
// three-file content identity and durable cache; this worker creates only the compatibility table.
//
// It speaks exactly once and exits. Captured library generations use validated UTF-8. The optional
// legacy caller retains latin1 decoding; both interpret numeric fields through the same parser.

import { readFileSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import { parseSpellsUs } from './resist/spellsUsParse'
import { spellsUsSemantics } from './resist/spellsUsSemantics'
import { clientRowsFor, type ClientRowsResult } from './resist/spellsUsRows'
import { clientSupplementFor } from './resist/clientSpellEntries'
import type { ClientSupplement } from './data/clientSpellMerge'
import { caretLayout, dbstrHealth, type RowLayout, type SpellsUsSemantics } from '../shared/gameFileDetect'
import type { GameFileReport } from '../shared/gameFileHealth'
import type { SpellResistTable } from '../shared/resistTypes'

export interface ResistTableWorkerInit {
  path: string
  utf8?: boolean
  /** Absent means `table`, the original and only job before the health check. */
  job?: 'table' | 'dbstr' | 'rows' | 'supplement'
  /** The file version a `dbstr` verdict is stamped with. */
  version?: string
  /** The `rows` job: lower-cased spell names whose whole rows to return (resist/spellsUsRows.ts). */
  names?: string[]
}

export interface ResistTableWorkerReply {
  ok: boolean
  table?: SpellResistTable
  /** The file's row widths, measured on the same text, for the game-file health check. */
  layout?: RowLayout
  /** Whether the fields the parser reads look like themselves (resist/spellsUsSemantics.ts). */
  semantics?: SpellsUsSemantics
  /** The `dbstr` job's verdict. */
  report?: GameFileReport
  /** The `rows` job's answer: the item-effect card's client-file fallback. */
  rows?: ClientRowsResult
  /** The `supplement` job's answer: catalog rows the wiki lacks (resist/clientSpellEntries.ts). */
  supplement?: ClientSupplement
  error?: string
}

const init = workerData as ResistTableWorkerInit
const port = parentPort

function run(): ResistTableWorkerReply {
  const text = readFileSync(init.path, init.utf8 ? 'utf8' : 'latin1')
  if (init.job === 'dbstr') return { ok: true, report: dbstrHealth(text, init.version ?? '') }
  if (init.job === 'supplement') return { ok: true, supplement: clientSupplementFor(text) }
  if (init.job === 'rows') return { ok: true, rows: clientRowsFor(text, new Set(init.names ?? [])) }
  return { ok: true, table: parseSpellsUs(text), layout: caretLayout(text), semantics: spellsUsSemantics(text) }
}

let reply: ResistTableWorkerReply
try {
  reply = run()
} catch (err) {
  reply = { ok: false, error: err instanceof Error ? err.message : String(err) }
}
port?.postMessage(reply)
