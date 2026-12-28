// MCP over stdio, by hand: the few messages a server with text-only parameters
// needs. The SDK and zod would make the plugin 30 times bigger, too big for
// Claude's directory to read.
type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }

export interface ToolResult {
  content: Content[]
  isError?: boolean
}

interface Param {
  description?: string
  required?: boolean
}

export interface Tool {
  name: string
  description: string
  params: Record<string, Param>
  annotations: Record<string, string | boolean>
  run: (args: Partial<Record<string, string>>) => Promise<ToolResult>
}

export interface Server {
  name: string
  version: string
  instructions: string
  tools: Tool[]
}

type Id = string | number

interface Message {
  id?: Id
  method?: string
  params?: {
    protocolVersion?: string
    name?: string
    arguments?: Record<string, unknown>
    requestId?: Id
  }
}

type Params = NonNullable<Message['params']>
type Answer = { result: object } | { error: { code: number; message: string } }

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07']

export const text = (t: string, isError = false): ToolResult => ({
  content: [{ type: 'text', text: t }],
  isError
})

const describeTool = ({ name, description, params, annotations }: Tool): object => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(params).map(([key, p]) => [
        key,
        { type: 'string', description: p.description }
      ])
    ),
    required: Object.keys(params).filter((key) => params[key].required)
  },
  annotations
})

async function call(tools: Tool[], { name, arguments: given }: Params): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return text(`there is no tool "${name}"`, true)
  const args: Partial<Record<string, string>> = {}
  for (const [key, { required }] of Object.entries(tool.params)) {
    const value = given?.[key]
    if (typeof value === 'string') args[key] = value
    else if (required || value !== undefined) return text(`${name}: "${key}" must be text`, true)
  }
  return tool.run(args).catch((err) => text(err instanceof Error ? err.message : String(err), true))
}

async function answer(server: Server, { method, params }: Message): Promise<Answer> {
  const { name, version, instructions, tools } = server
  switch (method) {
    case 'initialize': {
      const protocolVersion = VERSIONS.find((v) => v === params?.protocolVersion) ?? VERSIONS[0]
      const serverInfo = { name, version }
      return { result: { protocolVersion, capabilities: { tools: {} }, serverInfo, instructions } }
    }
    case 'ping':
      return { result: {} }
    case 'tools/list':
      return { result: { tools: tools.map(describeTool) } }
    case 'tools/call':
      return { result: await call(tools, params ?? {}) }
    default:
      return { error: { code: -32601, message: 'Method not found' } }
  }
}

export function serve(server: Server): void {
  const open = new Set<Id>()

  const receive = async (line: string): Promise<void> => {
    let message: Message | null
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (!message?.method) return
    const { id, method, params } = message
    if (method === 'notifications/cancelled' && params?.requestId !== undefined)
      open.delete(params.requestId)
    if (id === undefined) return
    open.add(id)
    const reply = await answer(server, message)
    if (open.delete(id))
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...reply })}\n`)
  }

  let rest = ''
  process.stdin.setEncoding('utf8').on('data', (chunk) => {
    const lines = `${rest}${chunk}`.split('\n')
    rest = lines.pop() ?? ''
    lines.forEach(receive)
  })
}
