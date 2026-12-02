import { config } from '../../config/app'
import { unavailableReason } from './availability'
import { loadCourses } from './load'
import type { Course, Exercise } from './schema'

const prefix = '../../../content/courses/'
const bundled = import.meta.glob<string>('../../../content/courses/**/*.{json,md,sh,c,h}', {
  eager: true, query: '?raw', import: 'default',
})
const catalog = loadCourses(Object.fromEntries(Object.entries(bundled).map(([path, source]) => [path.slice(prefix.length), source])))

export const courses = catalog.filter((course) => !config.enabledCourses.length || config.enabledCourses.includes(course.id))
  .sort((a, b) => Number(a.id === 'c') - Number(b.id === 'c'))
export const coursePath = (course: Course) => `/cursussen/${course.id}`
export const exercisePath = (exercise: Exercise) => `/oefeningen/${exercise.key}`
export const listExercises = (course: Course) => course.modules.flatMap((module) => module.exercises)
export const findCourse = (id: string | undefined) => courses.find((course) => course.id === id)
export const findExercise = (key: string | undefined) => courses.flatMap(listExercises).find((exercise) => exercise.key === key)

export function adjacentExercises(course: Course, exercise: Exercise) {
  const list = listExercises(course)
  const position = list.findIndex((item) => item.key === exercise.key)
  return { previous: list[position - 1], next: list[position + 1], position: position + 1, total: list.length }
}

export function nextExercise(course: Course, completed: Record<string, string>, lastOpened?: string) {
  const available = listExercises(course).filter((exercise) => !unavailableReason(exercise))
  return available.find((exercise) => exercise.key === lastOpened && !completed[exercise.key])
    ?? available.find((exercise) => !completed[exercise.key])
    ?? available[0]
}

export const difficultyLabels = { beginner: 'Beginner', intermediate: 'Gevorderd', advanced: 'Expert' }
export const typeLabels = { practical: 'Praktijk', reading: 'Lezen', choice: 'Meerkeuze', open: 'Open vraag', 'c-code': 'C-praktijk' }
