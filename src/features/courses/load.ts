import type { ZodType } from 'zod'
import { courseSchema, exerciseSchema, moduleSchema, type Course } from './schema'

export function loadCourses(files: Record<string, string>) {
  const read = (path: string) => {
    const source = files[path]
    if (source === undefined) throw new Error(`Course content missing: ${path}`)
    return source
  }
  const parse = <T,>(schema: ZodType<T>, path: string) => {
    let raw
    try { raw = JSON.parse(read(path)) } catch (error) {
      throw new Error(`Could not load ${path}: ${String(error)}`)
    }
    const parsed = schema.safeParse(raw)
    if (!parsed.success) throw new Error(`${path}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`)
    return parsed.data
  }
  const seen = new Set<string>()
  const check = (expected: string, actual: string, path: string) => {
    if (expected !== actual) throw new Error(`${path}: ID "${actual}" must match folder "${expected}"`)
    if (seen.has(path)) throw new Error(`Duplicate content reference: ${path}`)
    seen.add(path)
  }
  const asset = (directory: string, name: string | undefined, extension: string) => {
    if (!name) return undefined
    if (!name.endsWith(extension)) throw new Error(`${directory}/${name}: expected ${extension}`)
    const source = read(`${directory}/${name}`)
    // Bash in the browser guest requires Unix line endings, including on Windows checkouts.
    return extension === '.sh' ? source.replaceAll('\r\n', '\n') : source
  }
  return Object.keys(files).filter((path) => /^[^/]+\/course\.json$/.test(path)).sort().map((path): Course => {
    const directory = path.slice(0, -'/course.json'.length)
    const definition = parse(courseSchema, path)
    check(directory, definition.id, path)
    return {
      ...definition,
      modules: definition.modules.map((moduleId) => {
        const folder = `${directory}/modules/${moduleId}`
        const module = parse(moduleSchema, `${folder}/module.json`)
        check(moduleId, module.id, folder)
        return {
          ...module,
          exercises: module.exercises.map((exerciseId) => {
            const root = `${folder}/exercises/${exerciseId}`
            const exercise = parse(exerciseSchema, `${root}/exercise.json`)
            check(exerciseId, exercise.id, root)
            return {
              ...exercise,
              key: `${definition.id}/${module.id}/${exercise.id}`,
              markdown: asset(root, exercise.instructions, '.md') ?? '',
              explanationMarkdown: asset(root, exercise.explanation, '.md'),
              solutionMarkdown: asset(root, exercise.solution, '.md'),
              ...(exercise.type === 'c-code' && {
                starterFiles: Object.fromEntries(exercise.sources.map((name) => [name, read(`${root}/${name}`)])),
              }),
              ...(exercise.type === 'practical' && {
                setupScript: asset(root, exercise.setup, '.sh'),
                validationScript: asset(root, exercise.validation, '.sh'),
              }),
            }
          }),
        }
      }),
    }
  })
}
