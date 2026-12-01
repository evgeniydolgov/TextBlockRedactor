import { useState } from 'react'
import { TextEditor } from './editor'
import { exampleDocument } from './editor/model/exampleDocument'
import './App.css'

function App() {
  const [document, setDocument] = useState(exampleDocument)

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
    </main>
  )
}

export default App
