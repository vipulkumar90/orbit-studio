import { expect, it } from 'vitest'
import { PRESETS } from './presets'
import { fromFile, toFile, type Project } from './projects'
import { blankArt, get, newArt, newId, openProject, undo, finish } from './store'

const { curve, style } = PRESETS[1]!
const layer = {
  id: 'l',
  x: 5,
  y: 6,
  rot: 7,
  scale: 1,
  extent: 1,
  visible: true,
  pattern: null,
  curve,
  style,
}
const project: Project = {
  id: 'p',
  name: 'Sun <b>&',
  created: 1000,
  updated: 2000,
  art: { ...blankArt(curve, style), paper: '#ECEAE4', layers: [layer] },
  progress: 0.4,
  pending: true,
  thumb: null,
}

it('carries a project through a file, under a new id', async () => {
  const { projects, bad } = fromFile(await toFile([project]).text(), newId)
  expect(bad).toBe(0)
  const [p] = projects
  expect(p!.id).not.toBe('p')
  expect({ ...p, id: 'p', art: { ...p!.art, layers: [layer] } }).toEqual(project)
  expect(p!.art.layers[0]!.curve).toEqual(curve)
})

it('takes the good projects from a damaged file and refuses other files', async () => {
  const file = JSON.parse(await toFile([project, project]).text()) as { projects: unknown[] }
  file.projects.push(null, { art: { layers: 'x' } })
  expect(fromFile(JSON.stringify(file), newId)).toMatchObject({ projects: [{}, {}], bad: 2 })
  const far = { ...project, art: { ...project.art, layers: [{ ...layer, x: 1e308 }] } }
  expect(fromFile(await toFile([far]).text(), newId)).toEqual({ projects: [], bad: 1 })
  for (const text of ['', '{', 'null', '[]', '{"app":"other","projects":[]}']) {
    expect(fromFile(text, newId)).toEqual({ projects: [], bad: 1 })
  }
})

it('gives every new artwork its own place, and undo goes back to the old one', () => {
  finish()
  const { project: first, art } = get()
  newArt()
  expect(get().project).not.toBe(first)
  expect(openProject(project)).toBe(true)
  expect(get().project).toBe('p')
  undo()
  undo()
  expect(get().project).toBe(first)
  expect(get().art).toBe(art)
})
