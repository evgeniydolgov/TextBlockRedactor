import { useState } from 'react'
import { memoryStorage } from './demo/memoryStorage'
import type { NoteDocument } from './editor'
import { exampleNotes } from './exampleNotes'
import { TextBlockRedactor, type MenuView } from './integration'
import { createRestDelivery, type TransferIssue } from './transfer'
import styles from './App.module.css'

type RequestPreview = { method: 'PUT' | 'POST'; path: string; body: unknown }

function reportTransferIssue(issue: TransferIssue) {
  console.error(issue.error)
}

function App() {
  const [selectedExample, setSelectedExample] = useState(exampleNotes[0])
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [transparent, setTransparent] = useState(false)
  const [editable, setEditable] = useState(true)
  const [menuView, setMenuView] = useState<MenuView>('header')
  const [document, setDocument] = useState<NoteDocument>([])
  const [request, setRequest] = useState<RequestPreview | null>(null)
  const [storage] = useState(memoryStorage)
  const [deliver] = useState(() => createRestDelivery({
    async updateBlock(id, body) {
      setRequest({ method: 'PUT', path: `/blocks/${id}`, body })
    },
    async updateBlocksOperations(body) {
      setRequest({ method: 'POST', path: '/blocks/operations', body })
    },
  }))

  function selectExample(example: (typeof exampleNotes)[number]) {
    if (example.id === selectedExample.id) return
    setSelectedExample(example)
    setDocument([])
    setRequest(null)
  }

  return (
    <main className={styles.page}>
      <div className={styles.workspace}>
        <header>
          <h1>Текстовый редактор</h1>
          <p>Обычный текст. Enter — новый абзац, Backspace — объединение в начале абзаца.</p>
        </header>
        <div className={styles.selector} role="group" aria-label="Пример заметки">
          {exampleNotes.map(example => (
            <button
              key={example.id}
              type="button"
              aria-pressed={selectedExample.id === example.id}
              onClick={() => selectExample(example)}
            >
              {example.label}
            </button>
          ))}
        </div>
        <div className={styles.settings} role="group" aria-label="Настройки демонстрации">
          <label>
            Тема
            <select value={theme} onChange={event => setTheme(event.currentTarget.value === 'dark' ? 'dark' : 'light')}>
              <option value="light">Светлая</option>
              <option value="dark">Тёмная</option>
            </select>
          </label>
          <label>
            Панель форматирования
            <select aria-label="Панель форматирования" value={menuView}
              onChange={event => setMenuView(event.currentTarget.value === 'floating' ? 'floating' : 'header')}
            >
              <option value="header">В шапке</option>
              <option value="floating">У выделения</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={transparent} onChange={event => setTransparent(event.currentTarget.checked)} />
            Прозрачный фон
          </label>
          <label>
            <input type="checkbox" checked={!editable} onChange={event => setEditable(!event.currentTarget.checked)} />
            Только просмотр
          </label>
        </div>
        <section className={styles.noteSurface} data-color-scheme={theme} aria-label="Демонстрация редактора">
          <TextBlockRedactor
            noteId={selectedExample.id}
            blocks={selectedExample.blocks}
            theme={theme}
            background={transparent ? 'transparent' : 'surface'}
            editable={editable}
            menuView={menuView}
            deliver={deliver}
            storage={storage}
            onInitialDocument={setDocument}
            onChange={setDocument}
            onIssue={reportTransferIssue}
          />
        </section>
      </div>
      <section className={styles.preview} aria-labelledby="document-preview-title">
        <h2 id="document-preview-title">Документ</h2>
        <pre>{JSON.stringify(document, null, 2)}</pre>
      </section>
      <section className={styles.preview} aria-labelledby="request-preview-title">
        <h2 id="request-preview-title">Последний запрос после паузы</h2>
        {request ? <>
          <p><code>{request.method} {request.path}</code></p>
          <pre>{JSON.stringify(request.body, null, 2)}</pre>
        </> : <p>Запросов пока нет</p>}
      </section>
    </main>
  )
}

export default App
