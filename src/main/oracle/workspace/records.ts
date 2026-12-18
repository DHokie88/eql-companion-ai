/**
 * The workspace record: ONE plain shape for everything the local workspace stores or serves —
 * durable notes and cached refresh rows alike. Seven fields, all portable, no paths and no
 * internals: this is what crosses every boundary in and out of the workspace.
 */
export const WORKSPACE_KINDS = ['character', 'client', 'history', 'web', 'notes'] as const
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number]

export interface WorkspaceRecord {
  kind: WorkspaceKind
  title: string
  text: string
  attribution: string
  date: string | null
  url: string | null
  id: string
}

/** The runtime shape check at every boundary: cached JSON, decoded note files, DB rows. */
export function isWorkspaceRecord(value: unknown): value is WorkspaceRecord {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Record<string, unknown>
  return hasKind(row) && hasTextFields(row) && hasNullableFields(row)
}

function hasKind(row: Record<string, unknown>): boolean {
  return typeof row.kind === 'string' && (WORKSPACE_KINDS as readonly string[]).includes(row.kind)
}

function hasTextFields(row: Record<string, unknown>): boolean {
  return typeof row.title === 'string' && typeof row.text === 'string'
    && typeof row.attribution === 'string'
    && typeof row.id === 'string' && row.id !== ''
}

function hasNullableFields(row: Record<string, unknown>): boolean {
  return (row.date === null || typeof row.date === 'string')
    && (row.url === null || typeof row.url === 'string')
}