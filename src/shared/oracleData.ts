/** The only inputs from the data settings pane. No renderer-selected file paths or server URLs. */
export const DATA_IPC = {
  status: 'oracle:data:status', options: 'oracle:data:options', save: 'oracle:data:save',
  install: 'oracle:data:install', folder: 'oracle:data:folder', rebuild: 'oracle:data:rebuild'
} as const
export interface DataOptions { mode: 'off' | 'preferred' | 'public'; discovery: 'none' | 'aw' }
export const defaultOptions: DataOptions = { mode: 'off', discovery: 'none' }
export interface DataStatus {
  options: DataOptions
  key: string
  subject: string
  coverage: string[]
  snapshot: boolean
  workspace: string
  model: string
  search: string
}
export type SaveRequest = { kind: 'note'; subject: string; title: string; text: string } |
  { kind: 'report'; thread: string; index: number; message: string }

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object') throw new Error('Missing data settings.')
  return input as Record<string, unknown>
}

export function dataOptions(input: unknown): DataOptions {
  const { mode, discovery } = record(input)
  if (mode !== 'off' && mode !== 'preferred' && mode !== 'public') throw new Error('Choose a research mode.')
  if (discovery === 'none' || (discovery === 'aw' && mode === 'public')) return { mode, discovery }
  throw new Error('Discovery needs public web access and a trusted search connection.')
}

const identifier = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id)
const bounded = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && Boolean(v.trim())
const validIndex = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
export function saveRequest(input: unknown): SaveRequest {
  const { kind, subject, title, text, thread, index, message } = record(input)
  if (kind === 'report' && identifier(thread) && identifier(message) && validIndex(index)) {
    return { kind, thread, index, message }
  }
  if (kind === 'note' && identifier(subject) && bounded(title, 100) && bounded(text, 16000)) {
    return { kind, subject, title: title.trim(), text: text.trim() }
  }
  throw new Error('Select a saved answer or enter a note with a title and up to 16000 characters.')
}
