import { Check, ChevronDown, CircleCheck } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Confirm } from '../../components/Confirm'
import { Markdown } from '../../components/Markdown'
import { environments, useRuntime } from '../../runtime'
import { adjacentExercises, coursePath, difficultyLabels, exercisePath, findCourse, findExercise, typeLabels } from '../courses/catalog'
import type { Course, Exercise } from '../courses/schema'
import { usePersistence } from '../progress/context'
import { captureEvidence } from '../progress/storage'
import { TerminalPanel } from '../terminal/TerminalPanel'
import { ExerciseEngine, type ExerciseState } from './engine'

const engine = new ExerciseEngine(environments.course)
const CWorkspace = lazy(() => import('../c-code/CWorkspace').then(({ CWorkspace }) => ({ default: CWorkspace })))

type Report = { success: boolean; message: string }

function Splitter({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const change = (value: number) => onChange(Math.min(63, Math.max(30, Math.round(value))))
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect()
    if (bounds) change((event.clientX - bounds.left) / bounds.width * 100)
  }
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    change(event.key === 'Home' ? 30 : event.key === 'End' ? 63 : width + (event.key === 'ArrowLeft' ? -2 : 2))
  }
  return <div className="splitter" role="separator" aria-label="Breedte instructiepaneel" aria-orientation="vertical"
    aria-valuemin={30} aria-valuemax={63} aria-valuenow={width} tabIndex={0} onKeyDown={keydown} onPointerMove={drag}
    onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}><span /></div>
}

function Hints({ exercise }: { exercise: Exercise }) {
  const [shown, setShown] = useState(1)
  if (!exercise.hints.length && !exercise.solutionMarkdown && !exercise.explanationMarkdown) return null
  return <section className="hints" aria-label="Hulp bij de opdracht">
    {!!exercise.hints.length && <details className="disclosure">
      <summary><span className="show-hint">Toon hint</span><span className="hide-hint">Hints</span><ChevronDown size={16} aria-hidden="true" /></summary>
      <ol className="hint-list" aria-live="polite">
        {exercise.hints.slice(0, shown).map((hint, index) => <li key={index}>{hint}</li>)}
      </ol>
      {shown < exercise.hints.length && <button className="button secondary" onClick={() => setShown(shown + 1)}>Volgende hint</button>}
    </details>}
    {exercise.explanationMarkdown && <details className="disclosure"><summary>Uitleg<ChevronDown size={16} aria-hidden="true" /></summary><Markdown source={exercise.explanationMarkdown} /></details>}
    {exercise.solutionMarkdown && <details className="disclosure"><summary>Voorbeeldoplossing<ChevronDown size={16} aria-hidden="true" /></summary><Markdown source={exercise.solutionMarkdown} /></details>}
  </section>
}

function TheoryTask({ exercise }: { exercise: Exercise }) {
  const { progress, updateProgress } = usePersistence()
  const [answer, setAnswer] = useState(progress.answers[exercise.key] ?? '')
  const [report, setReport] = useState<Report>()
  const completed = Boolean(progress.completed[exercise.key])

  function submit() {
    const value = answer.trim()
    if ((exercise.type === 'choice' || exercise.type === 'open') && !value) return
    const success = exercise.type !== 'choice' || value === exercise.correctOption
    const saved = updateProgress((current) => ({
      ...current,
      answers: value ? { ...current.answers, [exercise.key]: value } : current.answers,
      completed: success ? { ...current.completed, [exercise.key]: new Date().toISOString() } : current.completed,
    }))
    if (saved) setReport({ success, message: exercise.type === 'choice'
      ? success ? exercise.feedback : 'Dit antwoord klopt nog niet. Bekijk de uitleg en probeer opnieuw.'
      : exercise.type === 'open' ? 'Je antwoord is opgeslagen.' : 'De leesopdracht is afgerond.' })
  }

  return <form className="theory-form" onSubmit={(event) => { event.preventDefault(); submit() }}>
    {exercise.type === 'open' && <label htmlFor="theory-answer">Jouw antwoord
      <textarea id="theory-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} rows={6} maxLength={12_000} required placeholder="Schrijf je antwoord…" />
    </label>}
    {exercise.type === 'choice' && <fieldset><legend>Kies één antwoord</legend>
      {exercise.options.map((option) => <label key={option.id} className="choice-option">
        <input type="radio" name="answer" value={option.id} checked={option.id === answer} onChange={() => setAnswer(option.id)} required />{option.label}
      </label>)}
    </fieldset>}
    <button className="button primary" disabled={exercise.type === 'reading' && completed}><Check size={17} />
      {exercise.type === 'reading' ? completed ? 'Afgerond' : 'Markeer als gelezen' : exercise.type === 'choice' ? 'Controleer antwoord' : 'Antwoord opslaan'}
    </button>
    {report && <Feedback report={report} />}
  </form>
}

function Feedback({ report }: { report: Report }) {
  return <div className={`feedback ${report.success ? 'success' : 'failure'}`} role="status">
    {report.success && <CircleCheck size={18} />}<p>{report.message}</p>
  </div>
}

function Workspace({ course, exercise }: { course: Course; exercise: Exercise }) {
  const { progress, updateProgress } = usePersistence()
  const { runtime, state } = useRuntime('course')
  const [width, setWidth] = useState(43)
  const [phase, setPhase] = useState<ExerciseState>('waiting')
  const [directory, setDirectory] = useState<string>()
  const [report, setReport] = useState<Report>()
  const [capture, setCapture] = useState('')
  const { previous, next, position, total } = adjacentExercises(course, exercise)
  const practical = exercise.type === 'practical'
  const coding = exercise.type === 'c-code'
  const split = practical || coding
  const unavailable = engine.unavailable(exercise)
  const completed = Boolean(progress.completed[exercise.key])

  useEffect(() => {
    updateProgress((current) => ({ ...current, lastCourse: course.id, lastExercise: exercise.key }))
  }, [course.id, exercise.key, updateProgress])

  useEffect(() => {
    if (state.status !== 'ready' || !practical || unavailable) {
      setDirectory(undefined)
      setPhase('waiting')
      setReport(undefined)
      return
    }
    let current = true
    setPhase('preparing')
    void engine.prepare(exercise).then((cwd) => {
      if (!current) return
      setDirectory(cwd)
      setPhase('ready')
    }, (error: unknown) => {
      if (!current) return
      setReport({ success: false, message: error instanceof Error ? error.message : String(error) })
      setPhase('error')
    })
    return () => { current = false }
  }, [state.status, exercise, practical, unavailable])

  async function validate() {
    setPhase('checking')
    setReport(undefined)
    try {
      const result = await engine.validate(exercise)
      if (runtime.getState() === state) setReport(result)
      if (result.success) updateProgress((current) => ({
        ...current, completed: { ...current.completed, [exercise.key]: new Date().toISOString() },
      }))
    } catch (error) {
      if (runtime.getState() === state) {
        setReport({ success: false, message: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      if (runtime.getState() === state) setPhase('ready')
    }
  }

  async function reset() {
    setPhase('resetting')
    setDirectory(undefined)
    setReport(undefined)
    setCapture('')
    try {
      const cwd = await engine.prepare(exercise, true)
      if (runtime.getState() !== state) return
      setDirectory(cwd)
      setPhase('ready')
      setReport({ success: true, message: 'De werkmap is opnieuw voorbereid.' })
    } catch (error) {
      if (runtime.getState() !== state) return
      setPhase('error')
      setReport({ success: false, message: error instanceof Error ? error.message : String(error) })
    }
  }

  const blocked = unavailable ?? (phase === 'error' ? 'Voorbereiden mislukt. Kies Opnieuw beginnen om de werkmap opnieuw aan te maken.' : undefined)
  const terminal = practical ? <TerminalPanel runtime={runtime} state={state} cwd={directory} blocked={blocked}
    preparing={state.status === 'ready' && !directory} onCapture={(text) => {
      if (updateProgress((current) => captureEvidence(current, exercise.key, text))) setCapture('Terminaluitvoer vastgelegd.')
    }} /> : undefined

  return <div className={`workspace ${split ? 'practical' : 'theory'}`}>
    <header className="workspace-header">
      <div className="workspace-meta">
        <span>Opdracht {position} van {total}</span><span aria-hidden="true">·</span><span>{typeLabels[exercise.type]}</span>
        <span aria-hidden="true">·</span><span>{exercise.estimatedMinutes} min</span><span aria-hidden="true">·</span><span>{difficultyLabels[exercise.difficulty]}</span>
      </div>
      <div className="workspace-title">
        <h1 className="page-title">{exercise.title}</h1>
        {completed && <span className="completed-label"><CircleCheck size={16} aria-hidden="true" />{practical ? 'Eerder voltooid' : 'Voltooid'}</span>}
      </div>
      <p className="exercise-description">{exercise.description}</p>
    </header>
    <div className="workspace-split" style={split ? { '--instruction-width': `${width}fr`, '--terminal-width': `${100 - width}fr` } as CSSProperties : undefined}>
      <section className="instructions" aria-label="Instructies">
        <div className="exercise-objectives"><h2>Leerdoelen</h2><ul>{exercise.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul></div>
        <Markdown source={exercise.markdown} />
        <Hints exercise={exercise} />
        {practical ? <div className="exercise-actions">
          <div className="flex flex-wrap gap-2">
            <button className="button primary" onClick={() => { void validate() }} disabled={state.status !== 'ready' || phase !== 'ready' || Boolean(unavailable)}>
              {phase === 'checking' ? 'Controleren…' : 'Controleer opdracht'}
            </button>
            <Confirm title="Opnieuw beginnen?" description="De bestanden in deze oefenmap worden vervangen door de startbestanden. Je voortgang blijft bewaard."
              action="Reset opdracht" disabled={state.status !== 'ready' || (phase !== 'ready' && phase !== 'error') || Boolean(unavailable)}
              onConfirm={() => { void reset() }}>Opnieuw beginnen</Confirm>
          </div>
          {report && <Feedback report={report} />}
          {capture && <p className="capture-status" role="status">{capture}</p>}
        </div> : !coding && <TheoryTask exercise={exercise} />}
      </section>
      {terminal && <><Splitter width={width} onChange={setWidth} />{terminal}</>}
      {coding && exercise.starterFiles && <><Splitter width={width} onChange={setWidth} />
        <Suspense fallback={<p role="status">C-editor laden…</p>}>
          <CWorkspace starterFiles={exercise.starterFiles} completed={completed} onComplete={() => {
            updateProgress((current) => ({ ...current, completed: { ...current.completed, [exercise.key]: new Date().toISOString() } }))
          }} />
        </Suspense>
      </>}
    </div>
    <nav className="exercise-pagination" aria-label="Opdrachtnavigatie">
      {previous ? <Link className="button quiet" to={exercisePath(previous)}>Vorige opdracht</Link> : <span />}
      {next ? <Link className="button quiet" to={exercisePath(next)}>Volgende opdracht</Link>
        : <Link className="button quiet" to={coursePath(course)}>Naar cursusoverzicht</Link>}
    </nav>
  </div>
}

export function ExercisePage() {
  const { courseId, moduleId, exerciseId } = useParams()
  const course = findCourse(courseId)
  const exercise = findExercise(`${courseId}/${moduleId}/${exerciseId}`)
  return course && exercise ? <Workspace key={exercise.key} course={course} exercise={exercise} />
    : <div className="page"><h1 className="page-title">Opdracht niet gevonden</h1><Link to="/" className="text-link">Naar overzicht</Link></div>
}
