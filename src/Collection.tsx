import { useEffect, useRef, useState } from 'react'
import { Dialog, IconButton } from './controls'
import { ExportDialog, type Source } from './ExportDialog'
import { useText } from './i18n'
import { PAPER } from './model'
import { inkOf } from './paint'
import {
  allProjects,
  fromFile,
  patchProject,
  putProjects,
  removeProject,
  toFile,
  type Project,
} from './projects'
import { download } from './render'
import { get, newArt, newId, openProject, shelveNow, thumbOf, useStore } from './store'

export const sourceOf = (p: Pick<Project, 'art' | 'progress' | 'name'>): Source => ({
  name: p.name || 'orbit-studio',
  layers: inkOf(p.art, p.progress),
  paper: p.art.paper ?? PAPER[get().theme],
  clear: p.art.clear,
})

type Message = 'broken' | 'failed' | { added: number; bad: number } | { removed: Project } | null

export function Collection({ onClose }: { onClose: () => void }) {
  const t = useText()
  const current = useStore((s) => s.project)
  const unsaved = useStore((s) => s.unsaved)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [message, setMessage] = useState<Message>(null)
  const [source, setSource] = useState<Source | null>(null)
  const file = useRef<HTMLInputElement>(null)

  /** Runs a change, then shows what is really stored. */
  const run = async (work: () => Promise<unknown>, after: Message = null) => {
    try {
      await work()
      setProjects(await allProjects())
      setMessage(after)
    } catch {
      setMessage('failed')
      setProjects((p) => p ?? [])
    }
  }
  useEffect(() => {
    const load = () => allProjects().then(setProjects)
    load()
      .then(shelveNow)
      .then(load)
      .catch(() => {
        setMessage('failed')
        setProjects([])
      })
    // Asks the browser not to clear this site's storage when space is short.
    void navigator.storage?.persist?.().catch(() => {})
  }, [])

  const read = async (files: File[]) => {
    const added: Project[] = []
    let bad = 0
    for (const f of files) {
      const found = fromFile(await f.text().catch(() => ''), newId)
      added.push(...found.projects)
      bad += found.bad
    }
    for (const p of added) p.thumb = await thumbOf(p.art, p.progress)
    await run(() => putProjects(added), { added: added.length, bad })
  }

  return (
    <Dialog title={t.collection} className="collection" onClose={onClose}>
      <div className="collection-bar">
        <button
          type="button"
          className="button strong"
          onClick={() => {
            newArt()
            onClose()
          }}
        >
          {t.new}
        </button>
        <button type="button" className="button" onClick={() => file.current?.click()}>
          {t.importFile}
        </button>
        <button
          type="button"
          className="button"
          disabled={!projects?.length}
          onClick={() =>
            download(toFile(projects!), `orbit-studio-${new Date().toLocaleDateString('sv')}`)
          }
        >
          {t.backup}
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          onChange={(e) => {
            void read([...e.target.files!])
            // So the same file can be chosen again.
            e.target.value = ''
          }}
        />
      </div>
      <p className="help">{t.collectionHelp}</p>
      <div role="status" className="collection-note">
        {(unsaved || message === 'failed') && <p>{t.storageFailed}</p>}
        {message === 'broken' && <p>{t.broken}</p>}
        {message && typeof message === 'object' && 'added' in message && (
          <p>{t.imported(message.added, message.bad)}</p>
        )}
        {message && typeof message === 'object' && 'removed' in message && (
          <p>
            {t.removed(message.removed.name || t.untitled)}
            <button type="button" onClick={() => run(() => putProjects([message.removed]))}>
              {t.undo}
            </button>
          </p>
        )}
      </div>
      {projects?.length === 0 && <p className="empty">{t.noProjects}</p>}
      <ul className="projects">
        {projects?.map((p) => (
          <li key={p.id} data-on={p.id === current}>
            <button
              type="button"
              className="project-open"
              aria-label={t.openProject(p.name || t.untitled)}
              onClick={() => {
                if (p.id !== current && !openProject(p)) return setMessage('broken')
                onClose()
              }}
            >
              <Shot blob={p.thumb} />
            </button>
            <Name project={p} onRename={(name) => run(() => patchProject(p.id, { name }))} />
            <p>{p.id === current ? t.onTable : <time>{when(p.updated, get().lang)}</time>}</p>
            <div className="project-tools">
              <IconButton
                icon="copy"
                label={t.duplicate}
                onClick={() =>
                  run(() =>
                    putProjects([
                      {
                        ...p,
                        id: newId(),
                        name: t.copyOf(p.name || t.untitled).slice(0, 80),
                        ...{ created: Date.now(), updated: Date.now() },
                      },
                    ]),
                  )
                }
              />
              <IconButton
                icon="export"
                label={t.export}
                disabled={!inkOf(p.art, p.progress).length}
                onClick={() => setSource(sourceOf(p))}
              />
              <IconButton
                icon="file"
                label={t.projectFile}
                onClick={() => download(toFile([p]), p.name || 'orbit-studio')}
              />
              <IconButton
                icon="trash"
                label={t.remove}
                onClick={() => {
                  // The table is cleared first, or autosave would bring the artwork straight back.
                  if (p.id === current) newArt()
                  void run(() => removeProject(p.id), { removed: p })
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {source && <ExportDialog source={source} onClose={() => setSource(null)} />}
    </Dialog>
  )
}

const when = (time: number, lang: string) =>
  new Date(time).toLocaleString(lang, {
    ...{ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    year: new Date(time).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })

function Shot({ blob }: { blob: Blob | null }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!blob || !ref.current) return
    const url = URL.createObjectURL(blob)
    ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return blob ? <img ref={ref} alt="" /> : <i />
}

function Name({ project, onRename }: { project: Project; onRename: (name: string) => void }) {
  const t = useText()
  const [name, setName] = useState(project.name)
  const save = () => name.trim() !== project.name && onRename(name.trim())
  return (
    <input
      className="project-name"
      aria-label={t.rename}
      placeholder={t.untitled}
      maxLength={80}
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
      }}
    />
  )
}
