// EQL MCP offline adapter (ask-data J).
//
// RULES THIS FILE OWNS:
// - The adapter is a PURE PLANNER + NORMALIZER: it routes a question to the
//   EQO-verified offline whitelist and normalizes what the host's call() returns.
//   It never spawns, connects, fetches or reads the clock.
// - Unrelated questions yield [] with ZERO call() invocations (early filter).
// - Tool args carry sanitized entity/search terms only - never the raw question.
// - signal.aborted is honored up front and between every await; an aborted run
//   returns [] (evidence is all-or-nothing, the host may retry with a fresh one).
// - A rejected call() is skipped, never fatal - unless the rejection is the abort.

import { routeQuestion } from './classify'
import { buildEvidenceRecord } from './records'
import { normalizeCallResult } from './response'
import type { McpCall, McpEvidenceRecord } from './types'
import { isWhitelistedTool } from './whitelist'

export type {
  McpCall,
  McpCallResult,
  McpEvidenceRecord,
  McpTextContent,
  ToolRequest,
} from './types'
export { ATTRIBUTION, MAX_TEXT_CHARS, TRUNCATION_MARKER, UPSTREAM } from './snapshot'
export { MCP_TOOL_WHITELIST, isWhitelistedTool } from './whitelist'
export { routeQuestion } from './classify'
export { evidenceId } from './records'

export async function mcpEvidence(
  question: string,
  call: McpCall,
  signal: AbortSignal,
): Promise<McpEvidenceRecord[]> {
  if (signal.aborted) return []
  const records: McpEvidenceRecord[] = []
  for (const request of routeQuestion(question)) {
    if (signal.aborted) return []
    // Defense in depth: the router only proposes whitelisted names, and a
    // non-whitelisted one is never handed to the host even if that changes.
    if (!isWhitelistedTool(request.tool)) continue
    let raw: unknown
    try {
      raw = await call(request.tool, request.args, signal)
    } catch {
      if (signal.aborted) return []
      continue
    }
    const normalized = normalizeCallResult(raw)
    if (normalized.status === 'empty') continue
    records.push(buildEvidenceRecord(request, normalized.text, normalized.status === 'malformed'))
  }
  return records
}