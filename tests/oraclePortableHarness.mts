import { createRequire } from 'node:module'
import { buildSync } from 'esbuild'

// Run the actual persistence, picker, probe and request code without loading Electron, touching
// userData or allowing an SSH process. All HTTP traffic goes to this test's loopback listener.
type Api = typeof import('../src/main/oracle/models.ts') & typeof import('../src/main/oracle/connection.ts')
  & typeof import('../src/main/oracle/provider.ts') & typeof import('../src/main/oracle/titleNaming.ts')
const source = buildSync({
  stdin: { contents: ['models', 'connection', 'provider', 'titleNaming'].map(name =>
    `export * from './src/main/oracle/${name}'`).join('\n'), resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['electron-store']
}).outputFiles[0].text

export function harness(legacy?: unknown) {
  const stores = new Map<string, Record<string, unknown>>([['oracle-connection', { connection: legacy }]])
  class Store {
    data: Record<string, unknown>
    constructor({ name, defaults }: { name: string; defaults: Record<string, unknown> }) {
      this.data = stores.get(name) ?? defaults
      stores.set(name, this.data)
    }
    get(key: string) { return structuredClone(this.data[key]) }
    set(key: string, value: unknown) { this.data[key] = structuredClone(value) }
  }
  const calls: string[] = []
  const require = createRequire(import.meta.url)
  function load(name: string) {
    if (name === 'electron-store') return Store
    if (name === 'node:child_process') return { spawn(command: string) { calls.push(command); throw new Error('Blocked process') } }
    return require(name)
  }
  function launch(): Api {
    const module = { exports: {} }
    new Function('require', 'module', source)(load, module)
    return module.exports as Api
  }
  return { launch, calls, stores }
}
