import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { loadEnv } from 'vite'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pkg = require('unkernel/package.json')
const sdk = dirname(require.resolve('unkernel/package.json'))
const output = 'public/runtime'
const release = `https://github.com/pithings/unkernel/releases/download/v${pkg.version}`
const images = {
  debian: '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450',
  alpine: '22e7226a1025ae2bdac7bc82c3508f037c20f73056fe0c8e8b1ae8c0a93b4095',
}

async function digest(file) {
  const sha = createHash('sha256')
  for await (const chunk of createReadStream(file)) sha.update(chunk)
  return sha.digest('hex')
}

await mkdir(output, { recursive: true })
for (const name of ['LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md']) {
  await copyFile(join(sdk, name), join(output, name))
}
const lock = require('../package-lock.json')
const notices = ['# LinuxLab third-party notices', await readFile('LICENSE', 'utf8')]
for (const [directory, entry] of Object.entries(lock.packages)) {
  if (!directory || (entry.dev && directory !== 'node_modules/tailwindcss')) continue
  const licenseFiles = (await readdir(directory)).filter((file) => /^(license|licence|notice|copying)([.-].*)?$/i.test(file))
  notices.push(`## ${directory.replace(/^node_modules\//, '')} ${entry.version} (${entry.license || 'see license'})`)
  for (const file of licenseFiles) notices.push(await readFile(join(directory, file), 'utf8'))
}
await writeFile(join(output, 'THIRD-PARTY-APP.txt'), notices.join('\n\n'))

const env = loadEnv('production', process.cwd(), 'VITE_')
const distro = process.argv[2] || env.VITE_LINUX_DISTRO || 'debian'
if (!Object.hasOwn(images, distro)) throw new Error(`Unknown distro: ${distro}`)
async function prepareDownload(file, url, checksum) {
  const existing = await digest(file).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (existing === checksum) return
  const staged = `${file}.${process.pid}.tmp`
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(180_000) })
    if (!response.ok || !response.body) throw new Error(`Runtime download failed: HTTP ${response.status}`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(staged))
    if (await digest(staged) !== checksum) throw new Error(`Runtime checksum mismatch: ${file}`)
    await rename(staged, file)
  } finally {
    await rm(staged, { force: true })
  }
}
const compiler = 'c127b7bfc0041d02c94045f40be7fb4b3eeb98cede25fad96261b7b90a82f405'
const app = require('../package.json')
const wasmer = join('node_modules', '@wasmer', 'sdk')
const browserSdk = join('public', 'assets', `c-sdk-${app.dependencies['@wasmer/sdk']}`)

async function prepareCompilerSdk() {
  const browserModules = ['index.js', 'node-compat.js', 'browser-worker.js', 'host-filesystem.js',
    'node-network-rpc.js', 'capi-worker-bridge.js']
  await mkdir(join(browserSdk, 'dist'), { recursive: true })
  await Promise.all(browserModules.map((name) => copyFile(join(wasmer, 'dist', name), join(browserSdk, 'dist', name))))

  const destination = join(browserSdk, 'pkg')
  const source = join(wasmer, 'pkg')
  await cp(source, destination, { recursive: true, filter: (file) => !/\.(mjs|ts)$/.test(file) })
  // Use .js for the generated modules so static hosts serve a JavaScript MIME type.
  const files = await readdir(source, { recursive: true })
  await Promise.all(files.filter((file) => /\.(mjs|js)$/.test(file)).map(async (file) => {
    const code = await readFile(join(source, file), 'utf8')
    const matches = /(['"])\.\/[^'"]+\.mjs\1/.test(code)
    if (matches || file.endsWith('.mjs')) {
      await writeFile(join(destination, file.replace(/\.mjs$/, '.js')), code.replace(/(['"]\.\/[^'"]+)\.mjs(['"])/g, '$1.js$2'))
    }
  }))
}

await Promise.all([
  prepareDownload(join(output, `${distro}.erofs`), `${release}/${distro}.erofs`, images[distro]),
  prepareDownload(join(output, 'c-clang.webc'), `https://cdn.wasmer.io/webcimages/${compiler}.webc`, compiler),
  prepareCompilerSdk(),
  copyFile('scripts/c-runtime-notices.md', join(output, 'C-RUNTIME-NOTICES.md')),
])
console.log(`Unkernel ${pkg.version} and ${distro} are ready in ${output}.`)
