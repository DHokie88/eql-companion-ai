import { pageEraKey } from '../pageEraDb'

export function spellExpansionKey(name: string): string {
  return pageEraKey(name.replace(/[`‘’]/g, "'"))
}
