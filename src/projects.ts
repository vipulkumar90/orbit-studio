import { readArt, type Art } from './model'

/** My Collection: every artwork made here, kept in the browser's own database. */
export interface Project {
  id: string
  /** Empty until the user gives one. */
  name: string
  created: number
  updated: number
  art: Art
  progress: number
  pending: boolean
  thumb: Blob | null
}

let opening: Promise<IDBDatabase> | null = null
const open = () =>
  (opening ??= new Promise<IDBDatabase>((done, fail) => {
    const ask = indexedDB.open('orbit-studio', 1)
    ask.onupgradeneeded = () => ask.result.createObjectStore('projects', { keyPath: 'id' })
    ask.onsuccess = () => {
      // The browser can close it under storage pressure. The next call opens it again.
      ask.result.onclose = () => (opening = null)
      done(ask.result)
    }
    ask.onerror = () => fail(ask.error ?? new Error('no storage'))
  }).catch((e) => {
    opening = null
    throw e
  }))

async function inStore<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore, done: (v: T) => void) => void,
): Promise<T> {
  const db = await open()
  return new Promise((ok, fail) => {
    const tx = db.transaction('projects', mode)
    let result: T
    work(tx.objectStore('projects'), (v) => (result = v))
    tx.oncomplete = () => ok(result)
    tx.onabort = tx.onerror = () => fail(tx.error ?? new Error('not saved'))
  })
}

export const allProjects = () =>
  inStore<Project[]>('readonly', (s, done) => {
    const ask = s.getAll() as IDBRequest<Project[]>
    ask.onsuccess = () => done(ask.result.sort((a, b) => b.updated - a.updated))
  })

/** The name an artwork was given, or nothing when it has none or storage is blocked. */
export const projectName = (id: string) =>
  inStore<string>('readonly', (s, done) => {
    const ask = s.get(id) as IDBRequest<Project | undefined>
    ask.onsuccess = () => done(ask.result?.name ?? '')
  }).catch(() => '')

export const putProjects = (projects: Project[]) =>
  inStore<void>('readwrite', (s) => projects.forEach((p) => s.put(p)))

export const removeProject = (id: string) => inStore<void>('readwrite', (s) => s.delete(id))

/** Changes part of a project. With `make`, a project that does not exist yet is created. */
export const patchProject = (id: string, patch: Partial<Project>, make = false) =>
  inStore<void>('readwrite', (s) => {
    const ask = s.get(id) as IDBRequest<Project | undefined>
    ask.onsuccess = () => {
      const now = Date.now()
      const blank = { id, name: '', created: now, updated: now, thumb: null }
      if (ask.result || make) s.put({ ...blank, ...ask.result, ...patch })
    }
  })

// --- Files ---

const APP = 'orbit-studio'

/** Projects as a file that another device can open. Pictures are left out, as they can be redrawn. */
export const toFile = (projects: Project[]) =>
  new Blob(
    [
      JSON.stringify({
        app: APP,
        version: 1,
        projects: projects.map(({ name, created, updated, art, progress, pending }) => ({
          ...{ name, created, updated, art, progress, pending },
        })),
      }),
    ],
    { type: 'application/json' },
  )

/** Reads a project file. Each project gets a new id, so nothing already here can be replaced. */
export function fromFile(text: string, newId: () => string): { projects: Project[]; bad: number } {
  try {
    const v = JSON.parse(text) as { app?: unknown; projects?: unknown } | null
    if (v?.app !== APP || !Array.isArray(v.projects)) return { projects: [], bad: 1 }
    const projects: Project[] = []
    for (const p of v.projects as (Partial<Record<keyof Project, unknown>> | null)[]) {
      const read = readArt({ ...(p?.art as object), progress: p?.progress, pending: p?.pending })
      if (!read) continue
      const now = Date.now()
      const time = (t: unknown) => (typeof t === 'number' && t > 0 && t <= now ? t : now)
      projects.push({
        id: newId(),
        name: typeof p?.name === 'string' ? p.name.slice(0, 80) : '',
        created: time(p?.created),
        updated: time(p?.updated),
        art: { ...read.art, layers: read.art.layers.map((l) => ({ ...l, id: newId() })) },
        progress: read.progress,
        pending: read.pending ?? true,
        thumb: null,
      })
    }
    return { projects, bad: v.projects.length - projects.length }
  } catch {
    return { projects: [], bad: 1 }
  }
}
