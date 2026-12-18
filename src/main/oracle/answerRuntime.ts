import { createHash } from 'node:crypto'
import { resolvedClasses, type ComboSnap } from '../../shared/classCombo'
import type { OracleScope } from '../../shared/oracle'
import { engineGeneration } from '../dataServer/engineClientHost'
import { serveModuleSnapshotOnly } from '../dataServer/serveShim'
import { effectiveEqRoot } from '../log/config'
import { getActiveCharacter } from '../session'
import { switchGeneration } from '../switchController'
import { answerTurn, stableContext, type TurnInput } from './answerPipeline'
import { searchReferences } from './client'
import { dataSubject, ensureSnapshot, researchOptions, withWorkspace } from './dataSession'
import { oracleReaders } from './dataReaders'
import { gearEvidence } from './gearAdvice'
import { personalEvidence } from './personal'
import { archiveEvidence } from './archive'
import { clientEvidence } from './clientData'
import { gameFileEvidence } from './gameFiles'
import { webEvidence } from './researchRuntime'
import { invoke } from './mcpHost'
import { mcpEvidence } from './mcpTools'
import { connection } from './connection'
import { completionText, requestLocalModel } from './provider'

function epoch(): string {
  return JSON.stringify([switchGeneration(), engineGeneration(), effectiveEqRoot(),
    getActiveCharacter()?.logPath, connection(), researchOptions()])
}

export function context(scope: OracleScope) {
  return stableContext(epoch, async () => {
    const selected = connection()
    const options = researchOptions()
    const character = getActiveCharacter()
    const current = character ? (await serveModuleSnapshotOnly('combo', ['current']))?.state as ComboSnap | undefined : null
    return createHash('sha256').update(JSON.stringify([effectiveEqRoot(), character?.logPath,
      current?.current ? resolvedClasses(current.current) : [], scope, selected, options])).digest('hex')
  })
}

/** All entry points use the same model snapshot, evidence permissions and session checks. */
export async function askWithEvidence(input: TurnInput) {
  const model = connection()
  const subject = dataSubject()
  const options = researchOptions()
  const readers = oracleReaders({
    saved: req => searchReferences(req.question, req.scope),
    personal: req => personalEvidence(req.question, req.signal),
    gear: req => gearEvidence(req.question, req.signal),
    files: req => gameFileEvidence(req.question, req.signal),
    archive: req => archiveEvidence(req.question, req.signal),
    spells: req => clientEvidence(req.question, req.signal),
    mcp: async req => await ensureSnapshot() ? mcpEvidence(req.question, invoke, req.signal) : [],
    notes: req => withWorkspace(subject, async db => (await db.search(req.question)).filter(row => row.kind === 'notes')),
    web: req => withWorkspace(subject, db => webEvidence(req.question, req.signal, options, db))
  })
  return answerTurn(input, {
    context: () => context(input.scope), model: model?.model ?? null,
    readers,
    complete: async messages => {
      if (!model) throw new Error('Configure a trusted model in Preferences.')
      return completionText(await requestLocalModel(model, {
        body: { model: model.model, messages, temperature: 0.15, max_tokens: 1200, chat_template_kwargs: { enable_thinking: false } }
      }, input.signal))
    }
  })
}
