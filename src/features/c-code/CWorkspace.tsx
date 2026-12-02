import { ChevronDown, Download, Play, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Confirm } from '../../components/Confirm'
import { config } from '../../config/app'
import { CSourceEditor } from './CSourceEditor'
import { INPUT_LIMIT, SOURCE_LIMIT, type RunRequest, type RunResponse } from './runner'

type Result = Extract<RunResponse, { kind: 'result' }>

export function CWorkspace({ starterFiles, completed, onComplete }: {
  starterFiles: Record<string, string>
  completed: boolean
  onComplete: () => void
}) {
  const [files, setFiles] = useState(starterFiles)
  const [selected, setSelected] = useState(Object.keys(starterFiles)[0]!)
  const [input, setInput] = useState('')
  const [status, setStatus] = useState('')
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const locked = busy || importing
  const worker = useRef<Worker | null>(null)
  const deadline = useRef<number | undefined>(undefined)

  const clearDeadline = useCallback(() => {
    window.clearTimeout(deadline.current)
    deadline.current = undefined
  }, [])

  const dispose = useCallback(() => {
    clearDeadline()
    worker.current?.terminate()
    worker.current = null
  }, [clearDeadline])

  useEffect(() => dispose, [dispose])

  function stop(message: string) {
    dispose()
    setBusy(false)
    setStatus(message)
  }

  function run() {
    if (deadline.current !== undefined || importing) return
    setResult(undefined)
    if (!window.crossOriginIsolated) {
      setStatus('De C-omgeving vereist HTTPS of localhost met COOP- en COEP-beveiligingsheaders.')
      return
    }
    setStatus('C-omgeving starten…')
    try {
      const instance = worker.current ?? new Worker(new URL('./c.worker.ts', import.meta.url), { type: 'module' })
      worker.current = instance
      setBusy(true)
      deadline.current = window.setTimeout(() => stop('De uitvoering is gestopt. Probeer het opnieuw.'), 120_000)
      instance.onmessage = ({ data }: MessageEvent<RunResponse>) => {
        if (worker.current !== instance) return
        if (data.kind === 'status') setStatus(data.message)
        else {
          clearDeadline()
          setBusy(false)
          setResult(data)
          setStatus(data.message)
        }
      }
      instance.onerror = () => {
        if (worker.current === instance) stop('De C-omgeving kon niet starten. Probeer het opnieuw.')
      }
      const base = new URL(`${config.base}runtime/`, location.origin)
      const request: RunRequest = {
        sdkUrl: new URL(`${config.base}assets/c-sdk-${config.cSdkVersion}/dist/index.js`, location.origin).href,
        compilerUrl: new URL('c-clang.webc', base).href,
        files,
        input: input && !input.endsWith('\n') ? `${input}\n` : input,
      }
      instance.postMessage(request)
    } catch {
      stop('De C-omgeving kon niet starten. Probeer het opnieuw.')
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([files[selected] ?? ''], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = selected
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="c-workspace" aria-labelledby="c-workspace-heading">
    <h2 id="c-workspace-heading">C-editor</h2>
    <p className="c-help">Je code draait lokaal in je browser. De compiler is ongeveer 111 MB. Download je bestanden voordat je deze opdracht verlaat.</p>
    <div className="c-file-bar">
      <label htmlFor="c-file">Bestand</label>
      <select id="c-file" value={selected} disabled={importing} onChange={(event) => setSelected(event.target.value)}>
        {Object.keys(files).map((name) => <option key={name}>{name}</option>)}
      </select>
      <button className="button secondary" onClick={download}><Download size={16} aria-hidden="true" />Download bestand</button>
    </div>
    <span id="c-source-label">Broncode voor {selected}</span>
    <CSourceEditor key={selected} label="c-source-label" value={files[selected] ?? ''} readOnly={locked}
      onChange={(source) => {
        setFiles((current) => ({ ...current, [selected]: source }))
        setResult(undefined)
        setStatus('')
      }} />
    <label htmlFor="c-import">Open een bestand in {selected}</label>
    <input id="c-import" type="file" accept=".c,.h" disabled={locked} onChange={(event) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      if (file.size > 4 * SOURCE_LIMIT || !file.name.endsWith(selected.slice(-2))) {
        setStatus('Kies een klein bronbestand met dezelfde extensie.')
        return
      }
      setImporting(true)
      void file.text().then((source) => {
        if (source.length > SOURCE_LIMIT || source.includes('\0')) {
          setStatus('Dit bestand is te groot of bevat binaire gegevens.')
          return
        }
        setFiles((current) => ({ ...current, [selected]: source }))
        setResult(undefined)
        setStatus(`${selected} is geopend.`)
      }, () => setStatus('Het bestand kon niet worden geopend.')).finally(() => setImporting(false))
    }} />
    <details className="disclosure c-input">
      <summary>Programma-invoer<ChevronDown size={16} aria-hidden="true" /></summary>
      <textarea id="c-input" aria-label="Testinvoer" rows={3} value={input} maxLength={INPUT_LIMIT} readOnly={locked}
        aria-describedby="c-input-help" onChange={(event) => {
          setInput(event.target.value)
          setResult(undefined)
          setStatus('')
        }} />
      <p id="c-input-help" className="c-help">Zet antwoorden voor je programma op aparte regels.</p>
    </details>
    <div className="flex flex-wrap gap-2">
      <button className="button primary" disabled={locked} onClick={run}><Play size={16} aria-hidden="true" />Uitvoeren</button>
      {busy && <button className="button secondary" onClick={() => stop('Uitvoering gestopt.')}><Square size={16} aria-hidden="true" />Stoppen</button>}
      <Confirm title="Startbestanden terugzetten?" description="Je wijzigingen in deze editor en de ingevulde invoer worden gewist."
        action="Startbestanden terugzetten" disabled={locked} onConfirm={() => {
          setFiles(starterFiles)
          setInput('')
          setResult(undefined)
          setStatus('Startbestanden teruggezet.')
        }}>Opnieuw beginnen</Confirm>
    </div>
    <p className="c-help" role="status">{status}</p>
    {result && <div className="c-output">
      <h3>Uitvoer</h3>
      <pre aria-label="Programma-uitvoer" tabIndex={0}>{result.stdout || 'Geen uitvoer.'}</pre>
      {result.stderr && <><h3>Meldingen</h3><pre aria-label="Compilatie- en programmameldingen" tabIndex={0}>{result.stderr}</pre></>}
    </div>}
    {result?.success && !completed && <div>
      <p className="c-help">Vergelijk de uitvoer met de opdracht voordat je deze afrondt.</p>
      <button className="button secondary" onClick={onComplete}>Markeer als afgerond</button>
    </div>}
  </section>
}
