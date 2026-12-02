# LinuxLab

LinuxLab is an open-source, account-free Linux learning app. It runs an ARM64 Debian 13 environment in a browser Web Worker using Unkernel. The initial Dutch course contains five modules, 13 hands-on exercises, and five reading or theory exercises. The playground has its own disk and supports up to four shell sessions. Nginx serves static files in production.

The Dutch C course contains seven browser-based exercises. The first run downloads a separately served, pinned Clang package of about 111 MB, prepared by `npm run assets`. Compilation and execution use separate network-disabled Wasmer sandboxes in a dedicated Web Worker. The C runner uses the application's base path and does not use `VITE_WISP_URL` or the Linux guest disks. Learners can download their source files and mark finished work after a successful run. See `runtime/C-RUNTIME-NOTICES.md` for toolchain provenance.

## Run locally

Use Node.js 24 or newer and install the dependencies and the matching Debian image.

```sh
npm ci
npm run assets
npm run dev
```

Open the URL printed by Vite. Select **Start met leren** or **Open speeltuin**, then **Linux starten** to start the guest. The image is about 78 MB on disk. Unkernel requests image ranges as they are needed. The first asset preparation downloads the pinned image from GitHub, verifies its SHA-256 checksum, and generates license notices. The files live under the ignored `public/runtime/` directory.

Vite can build and serve the production app locally.

```sh
npm run build
npm run preview
```

## Browser and runtime

LinuxLab uses the pinned [Unkernel SDK release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261129-61519ce). The SDK supports Debian and Alpine images and custom compatible ARM64 images. LinuxLab uses Debian by default and exposes Alpine as a configurable playground and theory environment. The shipped practical lessons require Debian and Bash.

Unkernel's [version-matched browser matrix](https://github.com/pithings/unkernel/blob/61519ce4e5ce3a34fe06d72844a40dbe188673da/README.md#-try-it-in-the-browser) lists Chrome or Edge 137+, Firefox 153+, and Safari 27+ on macOS or iOS/iPadOS 27. LinuxLab's automated real-runtime suite uses Chromium. The SDK checks for JSPI (`WebAssembly.Suspending`) and other WebAssembly features during boot. LinuxLab also needs a secure context (HTTPS or localhost), IndexedDB, Web Locks, Web Workers, and enough device memory to boot the guest.

The SDK compiles WebAssembly, starts its dedicated worker, opens the IndexedDB data disk, and connects to the guest command service. The runtime adapter uses `spawn` to give each xterm.js session a PTY with independent resize and input. It uses `exec` for startup checks, lesson setup, and validation with separate stdout, stderr, exit status, and signal. LinuxLab keeps the guest workers alive during navigation and opens a fresh PTY in each practical lesson's directory. Restart sends a guest poweroff and boots the same disk. Reset stops the guest before calling the SDK's disk reset. Course and playground disks are independent, and each disk has a single owner tab.

### Hosting requirements

- The kernel WASM needs `Content-Type: application/wasm`. The distro image needs byte-range requests returning `206 Partial Content`. Serve the image without content encoding that changes byte offsets.
- Vite and Nginx send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Cross-origin isolation enables the SDK's SharedArrayBuffer transport. LinuxLab runs one guest CPU in a worker. A browser with the required Wasm features can use the SDK's message transport when shared memory is unavailable.
- Unkernel creates its Web Workers from Blob URLs. If you add a Content Security Policy, allow `blob:` in `worker-src` and allow WebAssembly compilation in `script-src` with `'wasm-unsafe-eval'` on browsers that support that directive. Add the optional Wisp and asset origins to `connect-src` when applicable.
- The default app fonts, kernel, and distro image are self-hosted. If you move runtime assets to a different origin, allow the app origin via CORS, preserve MIME and range headers, and serve resources compatible with its COEP policy. Include the exact SDK release's `unkernel.wasm` and `debian.erofs` or `alpine.erofs` at the configured asset base.

### Guest networking and known limitations

Guest networking is disabled by default. The included practical exercises work with the prepared image and local guest tools. The lab still needs access to its static asset server for the kernel and image ranges. There is no offline installation or service worker.

An operator can configure an existing, access-controlled Wisp proxy using `VITE_WISP_URL`. This URL is visible in the build. Use `wss://` on HTTPS sites and restrict proxy access and destinations as appropriate for the deployment. LinuxLab ships no proxy. The SDK's Wisp transport has TCP and DNS limitations, including emulated DNS answers, no TCP half-close forwarding, and no general inbound guest connections. See the [pinned upstream networking and known limits](https://github.com/pithings/unkernel/blob/61519ce4e5ce3a34fe06d72844a40dbe188673da/README.md#-known-limits).

The Debian image uses Unkernel's init. Lessons on systemd, SSH connectivity, hardware-specific tooling, and Apache configuration are theory. The app does not start a network-facing Apache or SSH server. The default Bash shell flushes guest writes before redisplaying its prompt. Reloading while a command is running or background writes are pending can lose unflushed data. Terminal screenshots and PDF reports are deferred.

## Configuration

Copy `.env.example` to `.env` to customize local builds. Environment variables passed by the shell override the file. All frontend values are public.

| Setting | Default | Effect |
| --- | --- | --- |
| `APP_BASE_PATH` | `/` | Vite asset prefix and React Router basename. Supports nested URL paths. |
| `VITE_APP_NAME` | `LinuxLab` | Display name in the application. |
| `VITE_LINUX_DISTRO` | `debian` | Select `debian` or `alpine`. Run `npm run assets` again after changing it. |
| `VITE_LINUX_MEMORY_MIB` | `256` | Requested memory per guest worker. |
| `VITE_RUNTIME_ASSET_BASE` | <code>&lt;base&gt;runtime/</code> | Override the served location of the distro image and WASM. |
| `VITE_WISP_URL` | empty | Optional browser-accessible Wisp endpoint. |
| `VITE_ENABLE_PLAYGROUND` | `true` | Set to `false` to hide the playground and its controls. |
| `VITE_ENABLED_COURSES` | all | Comma-separated stable course IDs. |
| `HOST_PORT` | `3080` | Compose host port bound to 127.0.0.1. |

Changes to `APP_BASE_PATH` and `VITE_*` take effect after restarting Vite in development or rebuilding the production image. `HOST_PORT` can change when Compose recreates the service. Theme, terminal appearance, and terminal font size can change from Settings at runtime. The interface offers light, dark and system themes. New installations start in light mode.

## Course authoring

Add a directory under `content/courses`. The loader discovers courses from files included by Vite. The order comes from the `modules` array in `course.json` and the `exercises` array in `module.json`. Folder names and IDs must match. Use lowercase letters, numbers, and hyphens. Keep IDs stable because progress keys are `course-id/module-id/exercise-id`.

```text
content/courses/<course-id>/course.json
content/courses/<course-id>/modules/<module-id>/module.json
content/courses/<course-id>/modules/<module-id>/exercises/<exercise-id>/
  exercise.json
  instructions.md
  setup.sh
  validate.sh
  solution.md
```

A course supplies `id`, `title`, `description`, `difficulty`, `language`, `objectives`, and ordered `modules`. A module supplies `id`, `title`, `description`, and ordered `exercises`. Each exercise includes `id`, `title`, `description`, `difficulty`, `estimatedMinutes`, `objectives`, `instructions`, `type`, and `completion`. Optional files and progressive `hints` are declared in the exercise JSON. Markdown renders with raw HTML and external images disabled.

| Type | Completion | Additional fields |
| --- | --- | --- |
| `practical` | `validation` | `validation`, optional `setup`, `capabilities`, and `unavailableReason` |
| `open` | `written-answer` | A nonempty written answer saves completion |
| `choice` | `correct-choice` | `options` including `id` and `label`, `correctOption`, and `feedback` |
| `reading` | `acknowledgement` | The learner marks the page as read |

Use sibling filenames for `instructions`, `explanation`, `solution`, `setup`, and `validation`. The schema lives in `src/features/courses/schema.ts`. Production builds fail with the invalid file and fields when definitions, IDs, or file references are malformed.

### Practical setup and validation

- Keep each practical exercise's files relative to its working directory. The engine starts both the script and the learner's shell in `/home/user/linuxlab/<course>/<module>/<exercise>`.
- Setup runs once per directory. Make it repeatable if a prior attempt failed. The engine writes a marker after successful setup and removes only that exercise's directory on a confirmed exercise reset.
- Use Bash for bundled scripts, add the relevant capability requirements, and use fixtures available without network access. Leave hardware-specific or unavailable features in theory lessons, or mark the practical unavailable with a user-facing reason.
- Check actual resulting state such as file contents, ownership, modes, or installed package metadata. Use exit code zero on success and nonzero with an actionable message on failure. Keep output tight and commands finite. The engine uses a separate execution channel and syncs the disk after the scripts.
- Treat course scripts as trusted application source. LinuxLab only discovers scripts bundled at build time. The JSON importer accepts progress records and cannot install courses or run shell scripts. Client-side results are suitable for practice feedback and can be edited by the learner.

## Architecture and persistence

| Area | Location |
| --- | --- |
| Router and app layout | `src/app/` |
| Central configuration | `src/config/`, `vite.config.ts` |
| Runtime interface and Unkernel adapter | `src/runtime/` |
| Catalog validation, course engine, and pages | `src/features/courses/`, `content/courses/` |
| Setup, validation, and learning workspace | `src/features/exercises/` |
| xterm.js and PTY lifecycle | `src/features/terminal/` |
| Progress, preferences, and settings | `src/features/progress/` |
| Evidence reports and downloads | `src/services/export.ts` |

Progress and preferences use versioned LocalStorage schemas. Course progress, answers, and evidence can be exported and restored as JSON. The Markdown report includes course and exercise titles, completion, saved answers, and explicitly captured terminal output. Capturing stores the latest bounded text from the visible terminal history. It occurs only when the learner presses **Uitvoer vastleggen**.

Guest files live on Unkernel's separate IndexedDB disks. An exercise reset removes its working files, while a Linux environment reset removes all files on its disk. A progress reset clears completion and evidence. Browser storage is scoped to the origin and deployment path. Moving between root and subdirectory builds, browser profiles, or hostnames can make existing data inaccessible. Clearing site data removes both progress and Linux files. The progress export contains no disk image.

**Eerder voltooid** records a prior successful check or imported completion. Editing or resetting the guest files leaves that record in place. Use **Controleer oefening** to validate the files that exist now.

## Docker deployment

Compose builds and starts the root deployment.

```sh
docker compose up -d --build --wait
```

Open `http://localhost:3080/`. Compose publishes only to localhost and Nginx listens on container port 8080. `/healthz` verifies the HTTP service. The build stage fetches the runtime assets and builds the SPA. The final stage contains Nginx and the static build.

For the deployment at `https://liron.wtf/linuxlab/`, build with the public base and keep the existing Caddy instance in front.

```sh
APP_BASE_PATH=/linuxlab/ HOST_PORT=3080 docker compose up -d --build --wait
```

Add the redirect and the path handler to the existing Caddy site block.

```caddyfile
liron.wtf {
    redir /linuxlab /linuxlab/ 308

    handle_path /linuxlab/* {
        reverse_proxy 127.0.0.1:3080
    }

    # Existing site handlers remain here.
}
```

`handle_path` strips the prefix for Nginx. The browser still sees `/linuxlab/` on application routes, hashed build assets, and the disk image. Keep existing site handlers in place. Preserve Nginx's cross-origin isolation headers and pass through range requests to the image. If Caddy runs in a container, use a reachable upstream on a shared network, such as `linuxlab:8080`. Its loopback address refers to the Caddy container. Vite can also preview a subdirectory build directly.

```sh
APP_BASE_PATH=/linuxlab/ npm run build
APP_BASE_PATH=/linuxlab/ npm run preview
```

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Vitest covers schema and file validation, navigation, mocked exercise orchestration, base paths, and progress and export handling. Playwright builds and serves both the root and `/linuxlab/` production variants. It exercises the real Debian VM through xterm.js, runs all 13 practical workflows, and checks persistence, reset, storage ownership, and hashed WASM and range-served image paths. `PLAYWRIGHT_ROOT_URL` and `PLAYWRIGHT_PREFIX_URL` can target an already running deployment. Both should end in a slash. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can override the browser binary used for the run.

## Licenses and source

LinuxLab application code and original course content are MIT licensed. [MIT license](LICENSE)

The SDK is MIT. Unkernel's WASM contains GPL-covered code from the Linux kernel and base BusyBox system. The EROFS images contain software under several licenses. The build publishes bundled package license texts at `runtime/THIRD-PARTY-APP.txt` and includes Unkernel's `LICENSE`, `LICENSE-MIT`, and `THIRD-PARTY.md` under `runtime/`. Debian package copyright files are also available in the guest under `/usr/share/doc/*/copyright`. [Pinned upstream notices](https://github.com/pithings/unkernel/blob/61519ce4e5ce3a34fe06d72844a40dbe188673da/THIRD-PARTY.md)

For public binary redistribution, provide the complete corresponding source required by the applicable licenses, with exact revisions and build scripts. The asset preparer generates license notices and fetches binaries. Hosting the corresponding source is a deployment responsibility. Use the pinned Unkernel code and kernel patches, the pinned Alpine BusyBox recipe, and the Debian image recipe and snapshot to identify sources for the exact binaries. The Debian recipe also pins wland and xwayland-satellite. [GPLv2 source terms](https://spdx.org/licenses/GPL-2.0-only.html) · [Unkernel source](https://github.com/pithings/unkernel/tree/61519ce4e5ce3a34fe06d72844a40dbe188673da) · [BusyBox pin](https://github.com/pithings/unkernel/blob/61519ce4e5ce3a34fe06d72844a40dbe188673da/guest/base/pins.sh) · [Debian build pins](https://github.com/pithings/unkernel/blob/61519ce4e5ce3a34fe06d72844a40dbe188673da/guest/distro/debian/pins.sh) · [Debian snapshot](https://snapshot.debian.org/archive/debian/20261116T000000Z/)

## Contributing

Contributions, suggestions, and improvements are always welcome. Feel free to open an issue or submit a pull request.


