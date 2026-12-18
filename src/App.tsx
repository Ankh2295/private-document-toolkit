import { useEffect, useRef, useState, type DragEvent } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  Download,
  FileImage,
  Files,
  FileText,
  CodeXml,
  Grip,
  ImagePlus,
  Info,
  LockKeyhole,
  Plus,
  Redo2,
  RotateCw,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { Thumbnail } from './components/Thumbnail'
import { downloadName, exportPdf, importFiles } from './lib/documents'
import { changePages, createHistory, moveSelected, redo, undo, type History } from './lib/history'
import { PreviewManager } from './lib/previews'
import {
  MAX_PAGES,
  MAX_SESSION_BYTES,
  type ImageLayout,
  type PageRef,
  type Source,
} from './lib/types'

type Workspace = { sources: ReadonlyMap<string, Source>; history: History }
const emptyWorkspace = (): Workspace => ({ sources: new Map(), history: createHistory() })
const repository = 'https://github.com/Ankh2295/private-document-toolkit'
const dragType = 'application/x-private-document-page'
const bytesLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace)
  const current = useRef(workspace)
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set())
  const [layout, setLayout] = useState<ImageLayout>('original')
  const [scope, setScope] = useState('all')
  const [filename, setFilename] = useState('my-document')
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const [status, setStatus] = useState('Ready when you are. Everything happens on your device.')
  const [error, setError] = useState('')
  const [draggingFiles, setDraggingFiles] = useState(false)
  const dragDepth = useRef(0)
  // WebKit can strip custom MIME payloads from native drags.
  const draggedPage = useRef<string | null>(null)
  const [dialogMode, setDialogMode] = useState<'privacy' | 'clear' | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [previews] = useState(() => new PreviewManager())
  const urls = useRef(new Set<string>())
  const pages = workspace.history.present
  const selected = new Set(pages.filter((page) => selection.has(page.id)).map((page) => page.id))
  const retainedBytes = [...workspace.sources.values()].reduce(
    (total, source) => total + source.bytes.length,
    0,
  )
  const hasImages = [...workspace.sources.values()].some((source) => source.kind === 'image')
  const hasSession = workspace.sources.size > 0
  const exportCount = scope === 'all' ? pages.length : selected.size

  function update(transform: (previous: Workspace) => Workspace) {
    const next = transform(current.current)
    current.current = next
    setWorkspace(next)
  }

  function edit(transform: (previous: readonly PageRef[]) => readonly PageRef[], message: string) {
    if (working.current) return
    draggedPage.current = null
    update((previous) => ({
      ...previous,
      history: changePages(previous.history, transform(previous.history.present)),
    }))
    setStatus(message)
  }

  function navigateHistory(direction: 'undo' | 'redo') {
    if (working.current) return
    draggedPage.current = null
    update((previous) => ({
      ...previous,
      history: direction === 'undo' ? undo(previous.history) : redo(previous.history),
    }))
    setStatus(direction === 'undo' ? 'Last edit undone.' : 'Edit restored.')
  }

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (current.current.sources.size > 0) {
        event.preventDefault()
        draggedPage.current = null
        event.returnValue = ''
      }
    }
    function keyboard(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || working.current || dialog.current?.open) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable=true]')
      )
        return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      const backwards = key === 'z' && !event.shiftKey
      const previous = current.current
      const next = {
        ...previous,
        history: backwards ? undo(previous.history) : redo(previous.history),
      }
      current.current = next
      setWorkspace(next)
      setStatus(backwards ? 'Last edit undone.' : 'Edit restored.')
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('keydown', keyboard)
    const pendingUrls = urls.current
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('keydown', keyboard)
      for (const url of pendingUrls) URL.revokeObjectURL(url)
      previews.clear()
    }
  }, [previews])

  useEffect(() => {
    if (dialogMode && !dialog.current?.open) dialog.current?.showModal()
    if (!dialogMode && dialog.current?.open) dialog.current.close()
  }, [dialogMode])

  async function addFiles(files: File[]) {
    if (!files.length) return
    if (working.current) {
      setError('Please wait for the current operation before adding more files.')
      return
    }
    working.current = true
    setBusy(true)
    setError('')
    try {
      const existing = current.current
      const bytes = [...existing.sources.values()].reduce(
        (total, source) => total + source.bytes.length,
        0,
      )
      const imported = await importFiles(files, bytes, existing.history.present.length, setStatus)
      update((previous) => ({
        sources: new Map([
          ...previous.sources,
          ...imported.sources.map((source) => [source.id, source] as const),
        ]),
        history: changePages(previous.history, [...previous.history.present, ...imported.pages]),
      }))
      setStatus(
        `Added ${imported.pages.length} ${imported.pages.length === 1 ? 'page' : 'pages'} from ${files.length} ${files.length === 1 ? 'file' : 'files'}. Originals unchanged.`,
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'These files could not be imported.')
      setStatus('No files from that import were added. Your existing work is unchanged.')
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  async function download() {
    if (working.current || !exportCount) return
    working.current = true
    setBusy(true)
    setError('')
    setStatus('Preparing your PDF locally...')
    try {
      const snapshot = current.current
      const chosen = snapshot.history.present.filter(
        (page) => scope === 'all' || selected.has(page.id),
      )
      const bytes = await exportPdf(chosen, snapshot.sources, layout)
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
      )
      urls.current.add(url)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = downloadName(filename)
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => {
        URL.revokeObjectURL(url)
        urls.current.delete(url)
      }, 30_000)
      setStatus(
        `Downloaded ${downloadName(filename)} with ${chosen.length} ${chosen.length === 1 ? 'page' : 'pages'}.`,
      )
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The PDF could not be created. Your originals are unchanged.',
      )
      setStatus('Download failed. Your workspace is still available.')
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  function rotate(ids: ReadonlySet<string>) {
    edit(
      (previous) =>
        previous.map((page) =>
          ids.has(page.id) ? { ...page, rotation: (page.rotation + 90) % 360 } : page,
        ),
      'Pages rotated clockwise.',
    )
  }

  function duplicate(ids: ReadonlySet<string>) {
    if (current.current.history.present.length + ids.size > MAX_PAGES) {
      setError('A workspace can contain at most 200 pages. Remove some pages before duplicating.')
      return
    }
    edit(
      (previous) =>
        previous.flatMap((page) =>
          ids.has(page.id) ? [page, { ...page, id: crypto.randomUUID() }] : [page],
        ),
      'Selected pages duplicated.',
    )
  }

  function remove(ids: ReadonlySet<string>) {
    edit(
      (previous) => previous.filter((page) => !ids.has(page.id)),
      'Pages removed. Use Undo to bring them back.',
    )
  }

  function dropPage(event: DragEvent, target: string) {
    if (event.dataTransfer.types.includes('Files')) return
    const id = draggedPage.current
    if (!id) return
    event.preventDefault()
    event.stopPropagation()
    edit((previous) => {
      const from = previous.findIndex((page) => page.id === id)
      const to = previous.findIndex((page) => page.id === target)
      if (from < 0 || to < 0 || from === to) return previous
      const result = [...previous]
      const [moved] = result.splice(from, 1)
      result.splice(to, 0, moved)
      return result
    }, 'Page moved. Use Undo to restore its position.')
  }

  return (
    <>
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>
      <header className="site-header">
        <div className="brand">
          <span className="brand-mark">
            <Files size={25} aria-hidden />
          </span>
          <span>
            Private Document
            <span className="brand-bottom">
              Toolkit<span className="brand-dot">.</span>
            </span>
          </span>
        </div>
        <div className="header-actions">
          <span className="local-badge">
            <span /> Local by design
          </span>
          <button className="text-button" onClick={() => setDialogMode('privacy')}>
            <ShieldCheck size={17} aria-hidden />
            <span>Privacy</span>
          </button>
          <a
            className="source-link"
            href={repository}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View source on GitHub"
          >
            <CodeXml size={19} aria-hidden />
            <span>Source</span>
            <ArrowUpRight size={14} aria-hidden />
          </a>
        </div>
      </header>

      <main>
        <section className={`intro ${hasSession ? 'compact' : ''}`}>
          <div className="eyebrow">
            <span className="eyebrow-line" /> A LITTLE LESS PAPERWORK
          </div>
          <h1>
            Your documents.
            <br className="hero-break" /> Your device<span className="accent">.</span>
          </h1>
          <p>
            Merge, split, and organize PDFs. Turn images into pages.
            <br className="desktop-break" /> All in your browser. None on a server.
          </p>
        </section>

        <div className="app-layout">
          <section
            id="workspace"
            className={`workspace ${draggingFiles ? 'file-hover' : ''}`}
            aria-labelledby="workspace-title"
            aria-busy={busy}
            onDragEnter={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return
              event.preventDefault()
              dragDepth.current++
              setDraggingFiles(true)
            }}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) event.preventDefault()
            }}
            onDragLeave={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return
              dragDepth.current = Math.max(0, dragDepth.current - 1)
              if (dragDepth.current === 0) setDraggingFiles(false)
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return
              event.preventDefault()
              dragDepth.current = 0
              setDraggingFiles(false)
              void addFiles(Array.from(event.dataTransfer.files))
            }}
          >
            <div className="workspace-heading">
              <div>
                <h2 id="workspace-title">
                  <span className="section-index">01</span> Your workspace
                </h2>
                <p>
                  {pages.length
                    ? `${pages.length} ${pages.length === 1 ? 'page' : 'pages'} ready to arrange`
                    : 'A fresh start for your files'}
                </p>
              </div>
              {hasSession && (
                <button
                  className="button secondary small"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Plus size={16} aria-hidden /> Add files
                </button>
              )}
            </div>
            <input
              ref={input}
              type="file"
              tabIndex={-1}
              aria-label="Import PDF or image files"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              multiple
              disabled={busy}
              className="visually-hidden"
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []))
                event.target.value = ''
              }}
            />

            {error && (
              <div className="error-banner" role="alert">
                <Info size={19} aria-hidden />
                <span>{error}</span>
                <button
                  className="icon-button"
                  aria-label="Dismiss error"
                  onClick={() => setError('')}
                >
                  <X size={17} aria-hidden />
                </button>
              </div>
            )}

            {pages.length > 0 ? (
              <>
                <div className="workspace-toolbar" role="group" aria-label="Page editing tools">
                  <button
                    className="text-button select-all"
                    disabled={busy}
                    onClick={() =>
                      setSelection(
                        selected.size === pages.length
                          ? new Set()
                          : new Set(pages.map((page) => page.id)),
                      )
                    }
                  >
                    <CheckCheck size={17} aria-hidden />
                    {selected.size === pages.length ? 'Deselect all' : 'Select all'}
                  </button>
                  <span className="selected-count">{selected.size} selected</span>
                  <div className="toolbar-divider" />
                  <button
                    className="icon-button"
                    title="Move selected earlier"
                    aria-label="Move selected earlier"
                    disabled={busy || !selected.size}
                    onClick={() =>
                      edit(
                        (previous) => moveSelected(previous, selected, -1),
                        'Selected pages moved earlier.',
                      )
                    }
                  >
                    <ArrowLeft size={18} aria-hidden />
                  </button>
                  <button
                    className="icon-button"
                    title="Move selected later"
                    aria-label="Move selected later"
                    disabled={busy || !selected.size}
                    onClick={() =>
                      edit(
                        (previous) => moveSelected(previous, selected, 1),
                        'Selected pages moved later.',
                      )
                    }
                  >
                    <ArrowRight size={18} aria-hidden />
                  </button>
                  <button
                    className="icon-button"
                    title="Rotate selected clockwise"
                    aria-label="Rotate selected clockwise"
                    disabled={busy || !selected.size}
                    onClick={() => rotate(selected)}
                  >
                    <RotateCw size={17} aria-hidden />
                  </button>
                  <button
                    className="icon-button"
                    title="Duplicate selected"
                    aria-label="Duplicate selected"
                    disabled={busy || !selected.size}
                    onClick={() => duplicate(selected)}
                  >
                    <Copy size={17} aria-hidden />
                  </button>
                  <button
                    className="icon-button danger"
                    title="Remove selected"
                    aria-label="Remove selected"
                    disabled={busy || !selected.size}
                    onClick={() => remove(selected)}
                  >
                    <Trash2 size={17} aria-hidden />
                  </button>
                  <span className="toolbar-spacer" />
                  <button
                    className="icon-button"
                    title="Undo (Ctrl/Cmd+Z)"
                    aria-label="Undo"
                    disabled={busy || !workspace.history.past.length}
                    onClick={() => navigateHistory('undo')}
                  >
                    <Undo2 size={18} aria-hidden />
                  </button>
                  <button
                    className="icon-button"
                    title="Redo (Ctrl/Cmd+Shift+Z)"
                    aria-label="Redo"
                    disabled={busy || !workspace.history.future.length}
                    onClick={() => navigateHistory('redo')}
                  >
                    <Redo2 size={18} aria-hidden />
                  </button>
                </div>
                <ol className="page-grid" aria-label="Document pages in export order">
                  {pages.map((page, index) => {
                    const source = workspace.sources.get(page.sourceId)!
                    return (
                      <li
                        key={page.id}
                        className={`page-card ${selected.has(page.id) ? 'selected' : ''}`}
                        data-testid="page-card"
                        onDragOver={(event) => {
                          if (draggedPage.current) event.preventDefault()
                        }}
                        onDrop={(event) => dropPage(event, page.id)}
                      >
                        <div className="card-top">
                          <label className="page-selection">
                            <input
                              type="checkbox"
                              aria-label={`Select page ${index + 1}`}
                              checked={selected.has(page.id)}
                              disabled={busy}
                              onChange={(event) => {
                                setSelection((previous) => {
                                  const next = new Set(previous)
                                  if (event.target.checked) next.add(page.id)
                                  else next.delete(page.id)
                                  return next
                                })
                              }}
                            />
                            <span className="page-number">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                          </label>
                          <button
                            className="icon-button drag-handle"
                            aria-label={`Drag page ${index + 1}. Keyboard: select it and use Move earlier or later.`}
                            title="Drag to reorder; or select and use the arrow buttons"
                            draggable={!busy}
                            disabled={busy}
                            onDragStart={(event) => {
                              draggedPage.current = page.id
                              event.dataTransfer.setData(dragType, page.id)
                              event.dataTransfer.setData('text/plain', page.id)
                              event.dataTransfer.effectAllowed = 'move'
                            }}
                            onDragEnd={() => {
                              draggedPage.current = null
                            }}
                          >
                            <Grip size={17} aria-hidden />
                          </button>
                        </div>
                        <Thumbnail source={source} page={page} layout={layout} manager={previews} />
                        <div className="page-origin">
                          <span className={`file-kind ${source.kind}`}>
                            {source.kind === 'pdf' ? 'PDF' : 'IMG'}
                          </span>
                          <span title={source.name}>{source.name}</span>
                        </div>
                        <div className="card-bottom">
                          <span>Original {page.sourcePage + 1}</span>
                          <div>
                            <button
                              className="icon-button"
                              aria-label={`Rotate page ${index + 1} clockwise`}
                              title="Rotate clockwise"
                              disabled={busy}
                              onClick={() => rotate(new Set([page.id]))}
                            >
                              <RotateCw size={16} aria-hidden />
                            </button>
                            <button
                              className="icon-button"
                              aria-label={`Duplicate page ${index + 1}`}
                              title="Duplicate page"
                              disabled={busy}
                              onClick={() => duplicate(new Set([page.id]))}
                            >
                              <Copy size={16} aria-hidden />
                            </button>
                            <button
                              className="icon-button danger"
                              aria-label={`Remove page ${index + 1}`}
                              title="Remove page"
                              disabled={busy}
                              onClick={() => remove(new Set([page.id]))}
                            >
                              <Trash2 size={16} aria-hidden />
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>
                <p className="arrange-hint">
                  <Grip size={14} aria-hidden /> Drag pages to reorder, or select pages and use the
                  arrow buttons.
                </p>
              </>
            ) : (
              <div className="empty-workspace">
                <div className="paper-illustration" aria-hidden="true">
                  <div className="paper-back">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="paper-front">
                    <div className="mini-image">
                      <span className="sun" />
                      <span className="mountain" />
                    </div>
                    <div className="mini-lines">
                      <span />
                      <span />
                    </div>
                    <span className="pdf-stamp">PDF</span>
                  </div>
                  <div className="illustration-badge">
                    <Plus size={23} />
                  </div>
                </div>
                <h3>
                  {hasSession ? 'Room for a fresh arrangement.' : 'Good things come together.'}
                </h3>
                <p>
                  {hasSession
                    ? 'Undo to restore your pages, or add another file.'
                    : 'Drop your PDFs and images here.'}
                  <br />
                  Bring a few files. Leave with one tidy PDF.
                </p>
                <button
                  className="button primary import-button"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload size={18} aria-hidden />
                  {busy ? 'Reading files...' : 'Choose files'}
                  <Plus size={15} aria-hidden />
                </button>
                <div className="format-tags">
                  <span>
                    <FileText size={13} aria-hidden />
                    PDF
                  </span>
                  <span>
                    <FileImage size={13} aria-hidden />
                    JPG
                  </span>
                  <span>
                    <FileImage size={13} aria-hidden />
                    PNG
                  </span>
                </div>
                {hasSession && (
                  <button
                    className="text-button empty-undo"
                    disabled={busy || !workspace.history.past.length}
                    onClick={() => navigateHistory('undo')}
                  >
                    <Undo2 size={16} aria-hidden /> Undo last edit
                  </button>
                )}
              </div>
            )}

            <div className="workspace-bottom">
              <span>
                <LockKeyhole size={14} aria-hidden /> Files stay on this device
              </span>
              <span>
                25 MB / file <span aria-hidden="true">&middot;</span> 200 pages max
              </span>
            </div>
            {draggingFiles && (
              <div className="drop-overlay" aria-hidden="true">
                <Upload size={36} />
                <strong>Drop to add your files</strong>
              </div>
            )}
          </section>

          <aside className="export-panel" aria-labelledby="export-title">
            <div className="export-heading">
              <span className="section-index">02</span>
              <span>THE FINISHING TOUCH</span>
              <ArrowDown size={16} aria-hidden />
            </div>
            <h2 id="export-title">Make it yours.</h2>
            <p className="export-description">A fresh PDF. Just the pages you need.</p>
            <fieldset disabled={busy} className="export-scope">
              <legend>Pages to include</legend>
              <label className={`radio-option ${scope === 'all' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="scope"
                  value="all"
                  checked={scope === 'all'}
                  onChange={() => setScope('all')}
                />
                <span>All pages</span>
                <span className="count-pill">{pages.length}</span>
              </label>
              <label className={`radio-option ${scope === 'selected' ? 'active' : ''}`}>
                <input
                  type="radio"
                  name="scope"
                  value="selected"
                  checked={scope === 'selected'}
                  disabled={!selected.size}
                  onChange={() => setScope('selected')}
                />
                <span>Selected pages</span>
                <span className="count-pill">{selected.size}</span>
              </label>
            </fieldset>
            <label className="field-label" htmlFor="filename">
              File name
            </label>
            <div className="filename-field">
              <FileText size={17} aria-hidden />
              <input
                id="filename"
                value={filename}
                maxLength={84}
                disabled={busy}
                onChange={(event) => setFilename(event.target.value)}
              />
              {!filename.toLowerCase().endsWith('.pdf') && <span>.pdf</span>}
            </div>
            <label className="field-label" htmlFor="image-layout">
              Image page size
            </label>
            <div className="select-field">
              <select
                id="image-layout"
                value={layout}
                disabled={busy}
                onChange={(event) => setLayout(event.target.value as ImageLayout)}
              >
                <option value="original">Original proportions (96 dpi)</option>
                <option value="a4">Fit to A4 portrait</option>
                <option value="letter">Fit to Letter portrait</option>
              </select>
              <ChevronDown size={16} aria-hidden />
            </div>
            <p className="field-help">
              {hasImages
                ? 'Images fit without cropping. A4 and Letter use a 24-point margin.'
                : 'For JPG and PNG images. Existing PDF page sizes stay unchanged.'}
            </p>
            <button
              className="button download-button"
              disabled={busy || !exportCount}
              onClick={() => void download()}
            >
              <Download size={18} aria-hidden />
              {busy ? 'Working locally...' : 'Download PDF'}
              <span aria-hidden="true">{exportCount}</span>
            </button>
            <p className="export-caution">
              <Info size={14} aria-hidden />
              <span>
                Creates a new file. Forms, bookmarks, links, and digital signatures may not be
                preserved. Keep your originals.
              </span>
            </p>
            <div className="memory-section">
              <div>
                <span>Workspace memory</span>
                <span>{retainedBytes ? bytesLabel(retainedBytes) : '0 MB'} / 60 MB</span>
              </div>
              <progress
                value={retainedBytes}
                max={MAX_SESSION_BYTES}
                aria-label="Workspace memory budget"
              />
              <p>
                Files stay in memory for Undo. Reloading or closing this tab clears the workspace.
              </p>
            </div>
            <button
              className="text-button clear-button"
              disabled={busy || !hasSession}
              onClick={() => setDialogMode('clear')}
            >
              <Trash2 size={14} aria-hidden /> Clear workspace
            </button>
          </aside>
        </div>

        <p className={`workspace-status ${busy ? 'working' : ''}`} role="status" aria-live="polite">
          <span className="status-dot" />
          {status}
        </p>
        <section className="trust-strip" aria-label="Our privacy approach">
          <div>
            <span className="trust-icon">
              <ShieldCheck size={21} aria-hidden />
            </span>
            <div>
              <h3>No uploads. Really.</h3>
              <p>Your files never go to our servers.</p>
            </div>
          </div>
          <div>
            <span className="trust-icon">
              <ImagePlus size={21} aria-hidden />
            </span>
            <div>
              <h3>A place for every page.</h3>
              <p>Bring PDFs, photos, and scans together.</p>
            </div>
          </div>
          <div>
            <span className="trust-icon">
              <Check size={21} aria-hidden />
            </span>
            <div>
              <h3>Just open and get on.</h3>
              <p>No account, tracking, or paid unlocks.</p>
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <p>Less friction. More peace of mind.</p>
        <div>
          <a
            href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Licenses
          </a>
          <a href={repository} target="_blank" rel="noopener noreferrer">
            Open source, always <ArrowUpRight size={13} aria-hidden />
          </a>
        </div>
      </footer>

      <dialog
        ref={dialog}
        onCancel={() => setDialogMode(null)}
        onClose={() => setDialogMode(null)}
        aria-labelledby="dialog-title"
      >
        <button
          className="icon-button dialog-close"
          aria-label="Close dialog"
          onClick={() => setDialogMode(null)}
        >
          <X size={20} aria-hidden />
        </button>
        {dialogMode === 'clear' ? (
          <>
            <div className="dialog-icon">
              <Trash2 size={25} aria-hidden />
            </div>
            <h2 id="dialog-title">A clean slate?</h2>
            <p>
              This removes every imported file and the Undo history from this workspace. Download
              anything you want to keep first. Files on your device are not deleted.
            </p>
            <div className="dialog-actions">
              <button className="button secondary" onClick={() => setDialogMode(null)}>
                Keep working
              </button>
              <button
                className="button primary"
                onClick={() => {
                  if (working.current) return
                  previews.clear()
                  update(emptyWorkspace)
                  setSelection(new Set())
                  setScope('all')
                  setError('')
                  setStatus('Workspace cleared. Files on your device are unchanged.')
                  setDialogMode(null)
                }}
              >
                Clear all files
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="dialog-icon">
              <ShieldCheck size={27} aria-hidden />
            </div>
            <h2 id="dialog-title">Private by architecture.</h2>
            <p>
              Your document bytes are processed in this tab, not uploaded. The app has no document
              server, analytics, accounts, or document storage. PDF preview code, fonts, and workers
              are served with the app.
            </p>
            <h3>What still uses the network?</h3>
            <p>
              Your browser downloads the application and its preview assets from GitHub Pages.
              GitHub may record ordinary website access logs, such as your IP address. Opening the
              Source link takes you to GitHub.
            </p>
            <h3>What stays on your device?</h3>
            <p>
              Imported files stay in browser memory until cleared or the tab closes. Downloads are
              saved wherever your browser puts them. Clearing drops app references; it is not secure
              memory erasure.
            </p>
            <h3>Know the limits</h3>
            <p>
              25 MB per file, 60 MB retained in a workspace, 25 files per import, 200 pages, and
              16-megapixel images. Encrypted PDFs are unsupported. This organizer is not a
              redaction, signature-preservation, or metadata-sanitization tool.
            </p>
            <button className="button primary" onClick={() => setDialogMode(null)}>
              Back to my workspace
            </button>
          </>
        )}
      </dialog>
    </>
  )
}
