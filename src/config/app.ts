import pkg from '../../package.json'

const env = import.meta.env
const distro = env.VITE_LINUX_DISTRO === 'alpine' ? 'alpine' : 'debian'
const memory = Number(env.VITE_LINUX_MEMORY_MIB || 256)

export const config = {
  name: env.VITE_APP_NAME || 'LinuxLab',
  repository: 'https://github.com/liron06/linuxlab',
  language: 'nl',
  base: env.BASE_URL,
  version: pkg.version,
  unkernelVersion: pkg.dependencies.unkernel,
  cSdkVersion: pkg.dependencies['@wasmer/sdk'],
  runtime: {
    distro,
    distroLabel: distro === 'debian' ? 'Debian 13' : 'Alpine Linux',
    externalAssets: Boolean(env.VITE_RUNTIME_ASSET_BASE),
    assets: env.VITE_RUNTIME_ASSET_BASE || `${env.BASE_URL}runtime/`,
    memoryMiB: Number.isInteger(memory) && memory >= 128 && memory <= 2048 ? memory : 256,
    wisp: env.VITE_WISP_URL || '',
  },
  features: { playground: env.VITE_ENABLE_PLAYGROUND !== 'false' },
  enabledCourses: (env.VITE_ENABLED_COURSES ?? '').split(',').map((id: string) => id.trim()).filter(Boolean) as string[],
}

export function runtimeAsset(file: string, origin = location.origin) {
  const base = config.runtime.assets
  return new URL(file, new URL(base.endsWith('/') ? base : `${base}/`, origin)).href
}
