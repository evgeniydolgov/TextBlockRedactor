import { useState } from 'react'
import { memoryStorage } from './demo/memoryStorage'
import { editorDocumentToNoteDocument, TextBlockRedactor } from './integration'
import { exampleEditors } from './exampleEditors'
import { createLocalDraftStore, createRestDelivery, type TransferIssue } from './transfer'
import './App.css'

type RequestPreview = { method: 'PUT' | 'POST'; path: string; body: unknown }

function reportTransferIssue(issue: TransferIssue) {
  console.error(issue.error)
}

function App() {
  const [selectedExample, setSelectedExample] = useState(exampleEditors[0])
  const [document, setDocument] = useState(() => editorDocumentToNoteDocument(selectedExample.editor))
  const [request, setRequest] = useState<RequestPreview | null>(null)
  const [drafts] = useState(() => createLocalDraftStore(memoryStorage()))
  const [deliver] = useState(() => createRestDelivery({
    async updateBlock(id, body) {
      setRequest({ method: 'PUT', path: `/blocks/${id}`, body })
    },
    async updateBlocksOperations(body) {
      setRequest({ method: 'POST', path: '/blocks/operations', body })
    },
  }))

  function selectExample(example: (typeof exampleEditors)[number]) {
    if (example.id === selectedExample.id) return
    setSelectedExample(example)
    setDocument(editorDocumentToNoteDocument(example.editor))
    setRequest(null)
  }

  return (
    <main className="document-page">
      <header>
        <h1>Текстовый редактор</h1>
        <p>Обычный текст. Enter — новый абзац, Backspace — объединение в начале абзаца.</p>
      </header>
      <div className="example-selector" role="group" aria-label="Пример заметки">
        {exampleEditors.map(example => (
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
      <TextBlockRedactor
        noteId={selectedExample.id}
        editor={selectedExample.editor}
        deliver={deliver}
        drafts={drafts}
        onChange={setDocument}
        onIssue={reportTransferIssue}
      />
      <section className="document-preview" aria-labelledby="document-preview-title">
        <h2 id="document-preview-title">Документ</h2>
        <pre>{JSON.stringify(document, null, 2)}</pre>
      </section>
      <section className="document-preview" aria-labelledby="request-preview-title">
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
