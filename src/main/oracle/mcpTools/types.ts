// Shared types for the EQL MCP offline adapter. Records are PLAIN data:
// no class instances, no functions, nothing the host has to unwrap.

/** One evidence record. `kind` is always 'client' - these are reference-data facts. */
export interface McpEvidenceRecord {
  kind: 'client'
  title: string
  text: string
  attribution: string
  date: string | null
  url: string | null
  id: string
}

/** The host's MCP call seam. The adapter never spawns, connects or fetches itself. */
export type McpCall = (
  tool: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
) => Promise<unknown>

/** One planned (tool, args) pair from routeQuestion. `entity` flavors the record title. */
export interface ToolRequest {
  tool: string
  args: Record<string, unknown>
  entity: string | null
}

/** Upstream CallToolResult shape, verified at the pinned commit (server.ts toolResult). */
export interface McpTextContent {
  type: string
  text?: string
}

export interface McpCallResult {
  structuredContent?: unknown
  content?: McpTextContent[]
}