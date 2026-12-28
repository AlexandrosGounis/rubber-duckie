import { accessSync, constants, existsSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { bundle } from '../scripts/build-plugin.mjs'

const root = join(__dirname, '..')
const read = (path: string): string => readFileSync(join(root, path), 'utf8')

interface Manifest {
  $schema?: string
  name: string
  version: string
}
interface Servers {
  mcpServers: { duckie: { type: string; command: string } }
}
interface ClaudeServers {
  mcpServers: { duckie: { command: string; args: string[] } }
}
interface Marketplace {
  plugins: { name: string; source: string | { path: string } }[]
}

const manifest = (path: string): Manifest => JSON.parse(read(path))
const servers = (path: string): Servers => JSON.parse(read(path))
const claudeServers = (path: string): ClaudeServers => JSON.parse(read(path))
const marketplace = (path: string): Marketplace => JSON.parse(read(path))

describe('the installable plugin', () => {
  it('ships a server built from the current source', async () => {
    const { outputFiles } = await bundle({ write: false })
    expect(outputFiles?.[0].text === read('plugin/server/index.cjs'), 'run yarn plugin:build').toBe(
      true
    )
  })

  it('stays small enough for the Claude directory to read', () => {
    expect(statSync(join(root, 'plugin/server/index.cjs')).size).toBeLessThan(256 * 1024)
  })

  it('reads nothing from the environment of whoever installs it', () => {
    expect(read('plugin/server/index.cjs')).not.toMatch(/process\.env\s*[.[]/)
  })

  it('has everything the server needs, ready to run', () => {
    for (const file of ['start.sh', 'pointer_overlay', 'mac_input.node'])
      accessSync(join(root, 'plugin/server', file), constants.X_OK)
  })

  it('describes itself the same way to Claude and to Codex', () => {
    const { $schema, ...codex } = manifest('plugin/plugin.json')
    expect($schema).toMatch(/^https:\/\/agent-plugins\.org\/schemas\/1\.0\.0\//)
    expect(manifest('plugin/.claude-plugin/plugin.json')).toEqual(codex)
    expect(read('mcp/server.ts')).toContain(`version: '${codex.version}'`)
  })

  // Codex drops the server without a word when the command is an absolute path.
  it('starts from a path inside the plugin', () => {
    const { duckie } = servers('plugin/mcp.json').mcpServers
    expect(duckie.type).toBe('stdio')
    expect(duckie.command).toMatch(/^\.\//)
    accessSync(join(root, 'plugin', duckie.command), constants.X_OK)
  })

  it('starts with node itself in Claude', () => {
    const { command, args } = claudeServers('plugin/.mcp.json').mcpServers.duckie
    expect(command).toBe('node')
    accessSync(args[0].replace('${CLAUDE_PLUGIN_ROOT}', join(root, 'plugin')))
  })

  it('is listed in both marketplaces', () => {
    for (const file of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json']) {
      const [plugin] = marketplace(file).plugins
      expect(plugin.name).toBe('rubber-duckie')
      const path = typeof plugin.source === 'string' ? plugin.source : plugin.source.path
      expect(existsSync(join(root, path, 'plugin.json'))).toBe(true)
    }
  })
})
