/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Builds plugin/server from mcp/ and native/: yarn plugin:build
// Everything it writes is committed, so the plugin installs straight from GitHub.
import { build } from 'esbuild'
import { chmodSync, copyFileSync } from 'fs'
import { fileURLToPath } from 'url'

const root = fileURLToPath(new URL('..', import.meta.url))

// The binaries sit beside the bundle, not in native/build.
const js = `process.env.DUCKIE_MAC_INPUT ||= __dirname + '/mac_input.node'
process.env.DUCKIE_POINTER ||= __dirname + '/pointer_overlay'`

// Not minified: people and plugin directories should be able to read it.
export const bundle = (options = {}) =>
  build({
    absWorkingDir: root,
    entryPoints: ['mcp/server.ts'],
    outfile: 'plugin/server/index.cjs',
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'cjs',
    banner: { js },
    legalComments: 'inline',
    logLevel: 'warning',
    ...options
  })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await bundle()
  for (const file of ['mac_input.node', 'pointer_overlay']) {
    copyFileSync(`${root}native/build/Release/${file}`, `${root}plugin/server/${file}`)
    chmodSync(`${root}plugin/server/${file}`, 0o755)
  }
  console.log('built plugin/server')
}
