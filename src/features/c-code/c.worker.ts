import type { Output, Package, Wasmer as WasmerClient } from '@wasmer/sdk/browser'
import { INPUT_LIMIT, SOURCE_LIMIT, type RunRequest, type RunResponse } from './runner'

const outputBytes = 16_384
const network = { mode: 'disabled' } as const
let toolchain: { client: WasmerClient; compiler: Package } | undefined
let running = false

function send(message: RunResponse) {
  self.postMessage(message)
}

function result(output: Output, message: string, diagnostics = ''): RunResponse {
  const truncated = output.stdout.truncated || output.stderr.truncated
  return {
    kind: 'result', success: output.ok,
    message: truncated ? `${message} De uitvoer is ingekort.` : message,
    stdout: output.stdout.text(),
    stderr: [diagnostics, output.stderr.text()].filter(Boolean).join('\n'),
  }
}

self.addEventListener('message', (event: MessageEvent<RunRequest>) => {
  if (running) return
  running = true
  void run(event.data).catch((error: unknown): RunResponse => ({
    kind: 'result', success: false,
    message: 'De C-omgeving kon deze uitvoering niet voltooien.',
    stdout: '', stderr: error instanceof Error ? error.message : String(error),
  })).then((response) => {
    running = false
    send(response)
  })
})

async function loadToolchain(sdkUrl: string, compilerUrl: string) {
  if (toolchain) return toolchain
  send({ kind: 'status', message: 'C-omgeving laden…' })
  const { Wasmer }: typeof import('@wasmer/sdk/browser') = await import(/* @vite-ignore */ sdkUrl)
  const client = await Wasmer.create({ cache: false, parallelism: 1 })
  try {
    const response = await fetch(compilerUrl, { credentials: 'same-origin' })
    if (!response.ok) throw new Error('De C-compiler kon niet worden geladen.')
    const compiler = await client.packages.load(new Uint8Array(await response.arrayBuffer()))
    toolchain = { client, compiler }
    return toolchain
  } catch (error) {
    await client.close()
    throw error
  }
}

async function run({ sdkUrl, compilerUrl, files, input }: RunRequest): Promise<RunResponse> {
  const sources = Object.entries(files)
  if (!sources.length || sources.length > 8 || input.length > INPUT_LIMIT + 1 ||
      sources.some(([name, text]) => !/^[a-z0-9][a-z0-9-]*\.[ch]$/.test(name) || text.length > SOURCE_LIMIT)) {
    throw new Error('Controleer de bestandsnamen en de lengte van de code en invoer.')
  }

  const { client, compiler } = await loadToolchain(sdkUrl, compilerUrl)
  const compileSandbox = await client.sandboxes.create({
    packages: [compiler], network,
    files: Object.fromEntries(sources.map(([name, text]) => [`/workspace/${name}`, text])),
  })
  let executable: Uint8Array
  let diagnostics: string
  try {
    send({ kind: 'status', message: 'Compileren…' })
    const sourcePaths = sources.filter(([name]) => name.endsWith('.c')).map(([name]) => `/workspace/${name}`)
    const output = await compileSandbox.command(compiler, [
      '-std=c17', '-Wall', '-Wextra', '-Wl,--max-memory=67108864', ...sourcePaths, '-o', '/workspace/program.wasm',
    ]).run({ check: false, timeoutMs: 30_000, outputBytes })
    if (!output.ok) {
      return result(output, output.reason === 'timeout' ? 'Compileren duurde te lang.' : 'Compileren mislukt. Bekijk de meldingen hieronder.')
    }
    executable = await compileSandbox.fs.readFile('/workspace/program.wasm')
    diagnostics = output.stderr.text()
  } finally {
    await compileSandbox.close()
  }

  send({ kind: 'status', message: 'Programma uitvoeren…' })
  const program = await client.packages.load(executable)
  const runSandbox = await client.sandboxes.create({ packages: [program], network })
  try {
    const output = await runSandbox.command(program).run({ stdin: input, check: false, timeoutMs: 5_000, outputBytes })
    return result(output, output.ok ? 'Programma uitgevoerd.' : output.reason === 'timeout'
      ? 'Programma gestopt na 5 seconden.' : `Programma gestopt met exitcode ${output.exitCode}.`, diagnostics)
  } finally {
    await runSandbox.close()
  }
}
