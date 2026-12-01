import { useLayoutEffect, useRef, useState } from 'react'
import { TextEditor, type NoteDocument } from '../editor'
import { exampleDocument } from '../exampleDocument'
import { createDocumentTransfer, createLocalDraftStore, createRestDelivery, type DocumentTransfer } from '../transfer'
import { memoryStorage } from './memoryStorage'

type RequestPreview = { method: 'PUT' | 'POST'; path: string; body: unknown }

export function TransferDemo() {
  const [document, setDocument] = useState(exampleDocument)
  const [request, setRequest] = useState<RequestPreview | null>(null)
  const transfer = useRef<DocumentTransfer | null>(null)

  useLayoutEffect(() => {
    const session = createDocumentTransfer({
      noteId: 'demo-note',
      confirmed: exampleDocument,
      drafts: createLocalDraftStore(memoryStorage()),
      deliver: createRestDelivery({
        async updateBlock(id, body) {
          setRequest({ method: 'PUT', path: `/blocks/${id}`, body })
        },
        async updateBlocksOperations(body) {
          setRequest({ method: 'POST', path: '/blocks/operations', body })
        },
      }),
      onIssue: issue => console.error(issue.error),
    })
    transfer.current = session
    return () => {
      session.close()
      transfer.current = null
    }
  }, [])

  function onChange(next: NoteDocument) {
    setDocument(next)
    transfer.current?.update(next)
  }

  return <>
    <TextEditor initialContent={exampleDocument} onChange={onChange} />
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
  </>
}
