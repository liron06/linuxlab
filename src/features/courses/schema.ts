import { z } from 'zod'

export const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use a lowercase, kebab-case ID')
const text = z.string().trim().min(1)
const file = z.string().regex(/^[a-z0-9][a-z0-9.-]*\.(md|sh)$/)
const difficulty = z.enum(['beginner', 'intermediate', 'advanced'])
const capabilities = z.array(z.enum(['bash', 'debian', 'network', 'persistence', 'programmatic', 'terminal']))
const base = z.object({
  id,
  title: text,
  description: text,
  difficulty,
  estimatedMinutes: z.number().int().positive(),
  objectives: z.array(text).min(1),
  instructions: file,
  hints: z.array(text).default([]),
  explanation: file.optional(),
  solution: file.optional(),
})
export const exerciseSchema = z.discriminatedUnion('type', [
  base.extend({
    type: z.literal('practical'), completion: z.literal('validation'), capabilities: capabilities.default([]),
    setup: file.optional(), validation: file, unavailableReason: text.optional(),
  }),
  base.extend({ type: z.literal('open'), completion: z.literal('written-answer') }),
  base.extend({
    type: z.literal('choice'), completion: z.literal('correct-choice'),
    options: z.array(z.object({ id, label: text })).min(2),
    correctOption: id,
    feedback: text,
  }),
  base.extend({ type: z.literal('reading'), completion: z.literal('acknowledgement') }),
  base.extend({
    type: z.literal('c-code'), completion: z.literal('self-check'),
    sources: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*\.[ch]$/)).min(1).max(8)
      .refine((names) => names.some((name) => name.endsWith('.c')) && new Set(names).size === names.length,
        'Use unique filenames with at least one C source'),
  }),
]).superRefine((exercise, context) => {
  if (exercise.type !== 'choice') return
  const ids = new Set(exercise.options.map((option) => option.id))
  if (ids.size !== exercise.options.length) context.addIssue({ code: 'custom', path: ['options'], message: 'Option IDs must be unique' })
  if (!ids.has(exercise.correctOption)) context.addIssue({ code: 'custom', path: ['correctOption'], message: 'Correct option must exist' })
})

export const moduleSchema = z.object({
  id, title: text, description: text, exercises: z.array(id).min(1),
})
export const courseSchema = z.object({
  id, title: text, description: text, difficulty, language: text, objectives: z.array(text).min(1),
  modules: z.array(id).min(1),
})

export type ExerciseDefinition = z.infer<typeof exerciseSchema>
export type Exercise = ExerciseDefinition & {
  key: string
  markdown: string
  setupScript?: string
  validationScript?: string
  explanationMarkdown?: string
  solutionMarkdown?: string
  starterFiles?: Record<string, string>
}
export type CourseModule = Omit<z.infer<typeof moduleSchema>, 'exercises'> & { exercises: Exercise[] }
export type Course = Omit<z.infer<typeof courseSchema>, 'modules'> & { modules: CourseModule[] }
