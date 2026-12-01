import { useState } from 'react'
import { TextEditor } from './editor'
import { exampleDocument } from './exampleDocument'
import { TextBlockRedactor } from './integration'
import { exampleEditors } from './exampleEditors'
import './App.css'

function App() {
  const [document, setDocument] = useState(exampleDocument)
  const [selectedExample, setSelectedExample] = useState(exampleEditors[0])

  return (
    <main className="document-page">
      <header>
        <h1>Текстовый редактор</h1>
        <p>Обычный текст. Enter — новый абзац, Backspace — объединение в начале абзаца.</p>
      </header>
      <TextEditor initialContent={exampleDocument} onChange={setDocument} />
      <section className="document-preview" aria-labelledby="document-preview-title">
        <h2 id="document-preview-title">Документ</h2>
        <pre>{JSON.stringify(document, null, 2)}</pre>
      </section>
      <section className="integration-demo" aria-labelledby="integration-demo-title">
        <h2 id="integration-demo-title">Подключение через editor</h2>
        <p>Пример первичной загрузки из editor.document. Локальные правки не меняют исходный объект и не сохраняются.</p>
        <div className="example-selector" role="group" aria-label="Пример заметки">
          {exampleEditors.map(example => (
            <button
              key={example.id}
              type="button"
              aria-pressed={selectedExample.id === example.id}
              onClick={() => setSelectedExample(example)}
            >
              {example.label}
            </button>
          ))}
        </div>
        <TextBlockRedactor key={selectedExample.id} editor={selectedExample.editor} />
        <div className="document-preview">
          <h3>Входной editor.document</h3>
          <pre>{JSON.stringify(selectedExample.editor.document, null, 2)}</pre>
        </div>
      </section>
    </main>
  )
}

export default App
