import { accessSync, constants, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { bundle } from '../scripts/build-plugin.mjs'

const root = join(__dirname, '..')
const read = (path: string): string => readFileSync(join(root, path), 'utf8')
const json = (path: string): Record<string, never> => JSON.parse(read(path))

describe('the installable plugin', () => {
  it('ships a server built from the current source', async () => {
    const { outputFiles } = await bundle({ write: false })
    expect(outputFiles![0].text === read('plugin/server/index.cjs'), 'run yarn plugin:build').toBe(
      true
    )
  })

  it('has everything the server needs, ready to run', () => {
    for (const file of ['start.sh', 'pointer_overlay', 'mac_input.node'])
      accessSync(join(root, 'plugin/server', file), constants.X_OK)
  })

  it('describes itself the same way to Claude and to Codex', () => {
    const { $schema, ...codex } = json('plugin/plugin.json')
    expect($schema).toMatch(/^https:\/\/agent-plugins\.org\/schemas\/1\.0\.0\//)
    expect(json('plugin/.claude-plugin/plugin.json')).toEqual(codex)
    expect(read('mcp/server.ts')).toContain(`version: '${codex.version}'`)
  })

  // Codex drops the server without a word when the command is an absolute path.
  it('starts from a path inside the plugin', () => {
    type Servers = { mcpServers: { duckie: { type: string; command: string } } }
    const { duckie } = (json('plugin/mcp.json') as unknown as Servers).mcpServers
    expect(duckie.type).toBe('stdio')
    expect(duckie.command).toMatch(/^\.\//)
    accessSync(join(root, 'plugin', duckie.command), constants.X_OK)
  })

  it('is listed in both marketplaces', () => {
    type List = { plugins: { name: string; source: string | { path: string } }[] }
    for (const file of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json']) {
      const [plugin] = (json(file) as unknown as List).plugins
      expect(plugin.name).toBe('rubber-duckie')
      const path = typeof plugin.source === 'string' ? plugin.source : plugin.source.path
      expect(existsSync(join(root, path, 'plugin.json'))).toBe(true)
    }
  })
})
