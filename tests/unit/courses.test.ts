import { describe, expect, it } from 'vitest'
import { normalizeBase } from '../../src/config/base'
import { adjacentExercises, courses, listExercises, nextExercise } from '../../src/features/courses/catalog'
import { loadCourses } from '../../src/features/courses/load'
import { exerciseSchema } from '../../src/features/courses/schema'

const course = courses[0]!
const [first, second] = listExercises(course)

describe('course catalog and navigation', () => {
  it('loads ordered Dutch modules, exercise content, and practical scripts', () => {
    expect(course.modules).toHaveLength(5)
    expect(course.language).toBe('nl')
    expect(listExercises(course).filter((exercise) => exercise.type === 'practical' && exercise.validationScript)).toHaveLength(13)
    expect(first?.markdown).toContain('### Opdracht')
    expect(first?.validationScript).toContain('set -euo pipefail\n')
  })

  it('finds neighbors and resumes unfinished work', () => {
    expect(adjacentExercises(course, first!)).toMatchObject({ previous: undefined, next: second, position: 1, total: 18 })
    expect(nextExercise(course, { [first!.key]: 'done' }, first!.key)).toBe(second)
    expect(nextExercise(course, {}, second!.key)).toBe(second)
  })

  it('reports the course path and invalid fields', () => {
    expect(() => loadCourses({ 'demo/course.json': '{"id":"demo","title":""}' })).toThrow(/demo\/course.json: title:/)
    expect(() => loadCourses({ 'demo/course.json': '[' })).toThrow(/Could not load demo\/course.json/)
    expect(() => loadCourses({ 'demo/course.json': JSON.stringify({ ...course, id: 'demo', modules: ['missing-module'] }) })).toThrow(/missing-module\/module.json/)
  })

  it('rejects invalid option references and script paths', () => {
    const choice = listExercises(course).find((item) => item.type === 'choice')!
    expect(exerciseSchema.safeParse({ ...choice, correctOption: 'missing' }).success).toBe(false)
    expect(exerciseSchema.safeParse({ ...first, validation: '../../validate.sh' }).success).toBe(false)
  })
})

describe('deployment base', () => {
  it('accepts root and arbitrary nested paths', () => {
    expect(normalizeBase()).toBe('/')
    expect(normalizeBase('/linuxlab')).toBe('/linuxlab/')
    expect(normalizeBase('/a/b/')).toBe('/a/b/')
  })

  it.each(['//external.test', 'https://external.test/', 'linuxlab', '/a/../b', '/a//b', '/foo?bar'])('rejects %s', (value) => {
    expect(() => normalizeBase(value)).toThrow(/APP_BASE_PATH/)
  })
})
