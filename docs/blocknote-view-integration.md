# Подключение TextBlockRedactor вместо BlockNoteView

`TextBlockRedactor` принимает уже созданный экземпляр через `editor` и читает
снимок `editor.document` при монтировании. Он отображает простые абзацы через
собственный Tiptap. Создание экземпляра BlockNote, загрузка заметки и внешняя
обёртка `NoteEditor` остаются в приложении.

Изменения разрабатываются только в TextBlockRedactor. Подключение в другом
проекте и проверку в браузере пользователь выполняет самостоятельно.

## Вход

```tsx
import { TextBlockRedactor } from './integration'

// editor — тот же объект, который раньше передавался BlockNoteView.
<TextBlockRedactor editor={editor} />
```

Внешний тип `EditorDocumentSource` требует только доступное для чтения свойство
`document: unknown`. Дополнительные свойства и методы экземпляра допустимы;
оболочка не вызывает его команды. Вызывать `editor.document` в JSX, передавать
отдельный `blocks` или менять создание `useCreateBlockNote` не нужно.

Документ должен быть массивом обычных абзацев:

```ts
{
  id: '019f0000-0000-7000-8000-000000000001',
  type: 'paragraph',
  props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'text', text: 'Текст заметки', styles: {} }],
  children: [],
}
```

ID должны быть уникальными UUID v7. `content` допускает пустой массив или
несколько текстовых фрагментов без стилей; фрагменты объединяются. Порядок
определяет массив, а не серверный `position`. Поля `noteId`, `position`,
`createdAt` и `updatedAt` игнорируются. Объект `editor` и его блоки не меняются.
При `document: []` внутри нашего редактора появляется пустой абзац с новым ID;
он не записывается в исходный экземпляр.

Неподдерживаемые типы, форматирование, вложенность, неверная структура и ID
вызывают ошибку с пояснением. При наличии родительского React ErrorBoundary
он покажет свой fallback. Документ не урезается молча.

## Перенос в приложение

Для подключения с сохранением скопируйте `src/editor/`, `src/integration/` и `src/transfer/`
без папок `tests/` в одну общую папку целевого приложения. Сохраните соседство:

```text
text-block-redactor/
  editor/
  integration/
  transfer/
```

Например, при размещении в `src/vendor/text-block-redactor/` импорт будет таким:

```tsx
import { TextBlockRedactor } from 'src/vendor/text-block-redactor/integration'
```

Нужные зависимости: `@tiptap/core`, `@tiptap/react`, `@tiptap/pm`,
`@tiptap/extension-document`, `@tiptap/extension-paragraph`,
`@tiptap/extension-text` — все версии `3.35.1`; `uuid` — `14.0.2`.
Используйте React/ReactDOM 19 самого приложения. Список версий есть также в
[package.json](../package.json). Не копируйте `node_modules`, `main.tsx`, App,
общие стили демонстрации или конфигурацию Vite. CSS области редактора
импортируется самим модулем из `editor/editor.css`.

В существующем `NoteEditor` замените участок `<BlockNoteView>...</BlockNoteView>`
на `<TextBlockRedactor editor={editor} />`. `NoteContent`, его передачу `blocks`,
`key={activeNote.id}` и создание `editor` оставьте прежними. Импорт
`BlockNoteView`, если больше не используется, можно убрать.

Оболочка принимает `editor` и необязательный `onChange(document)`. Для режима
только чтения используйте представление приложения. Оболочка редактируема.

## Сохранение через BlocksAgent

Монтируйте компонент ниже в ветке, где загрузка серверных `blocks` завершена,
заметка состоит из поддерживаемых абзацев, `isEditable` и
`ffBlockOperationsEnable` включены. Передайте `key={noteId}` при смене заметки.
Пустой массив означает загруженную пустую заметку. Для этой ветки используйте
один механизм сохранения: старые `useNoteSaveChanges` и `useNoteFunctions`
монтируются только в ветке BlockNote. В них есть эффекты, которые могут
сохранять заметку даже при закомментированном `BlockNoteView`.

Пример для размещения рядом с каталогами `integration/` и `transfer/`:

```tsx
import { useLayoutEffect, useRef, useState } from 'react'
import { updateBlock, updateBlocksOperations } from 'src/agents/BlocksAgent'
import { BlocksOperation } from 'src/types/BlockTypes'
import { TextBlockRedactor, editorDocumentToNoteDocument } from './integration'
import {
  createDocumentTransfer, createRestDelivery, type DocumentTransfer,
  type TransferIssue,
} from './transfer'

const deliver = createRestDelivery({
  updateBlock,
  updateBlocksOperations: ({ noteId, operations }) => updateBlocksOperations({
    noteId,
    operations: operations.map(op => op.operation === 'DELETE'
      ? { ...op, operation: BlocksOperation.DELETE }
      : { ...op, operation: BlocksOperation.CREATE }),
  }),
})

export function WritableNote({ noteId, blocks }: { noteId: string; blocks: unknown[] }) {
  const [confirmed] = useState(() => editorDocumentToNoteDocument({ document: blocks }))
  const session = useRef<DocumentTransfer | null>(null)
  const [issue, setIssue] = useState<TransferIssue | null>(null)

  useLayoutEffect(() => {
    const transfer = createDocumentTransfer({ noteId, confirmed, deliver, onIssue: setIssue })
    session.current = transfer
    return () => {
      transfer.close()
      session.current = null
    }
  }, [noteId, confirmed])

  return <>
    <TextBlockRedactor editor={{ document: confirmed }}
      onChange={document => session.current?.update(document)} />
    {issue && <p role="alert">{String(issue.error)}</p>}
  </>
}
```

Для показа и базы сравнения пример берёт одни серверные блоки. Уже созданный
`editor` также можно передать оболочке, если его исходный документ получен из
той же загрузки. У пустой заметки подтверждённая база — `[]`. Первый введённый
абзац будет отправлен через CREATE с ID, выданным редактором.

После правки `update` записывает снимок в localStorage. Через секунду тишины
трансфер отправляет полный одиночный блок через PUT либо один диапазон через
POST. Ответ относится только к отправленному снимку. Для восстановления позже
можно прочитать `createLocalDraftStore().read(noteId)` из `./transfer`.
Каждая запись содержит `sessionId` и `document`. При новом открытии приложение
показывает серверный документ и сохраняет старый черновик отдельно.

### Обработка ошибок приложением

- `storage` означает сбой доступа к черновику. Текущий снимок доступен трансферу
  в памяти, отправка продолжается. После закрытия вкладки этот снимок может быть потерян.
- Для гарантированного отказа без записи клиент может отклонить Promise с
  `new DeliveryRejected(message)` из `./transfer`. Когда причина устранена,
  вызовите `session.current?.retry()` для повторной отправки актуального снимка.
- Любая другая ошибка доставки даёт `reconcile`. Если API сообщает о частичном
  успехе в теле ответа, обёртка клиента должна отклонить Promise. Заново загрузите
  блоки этой заметки и передайте их в `transfer.reconcile(editorDocumentToNoteDocument({ document: blocks }))`.
  Для асинхронного чтения сохраните ссылку на исходную сессию до начала запроса.
  Закрытая сессия проигнорирует результат. Вызов с новой базой сохраняет локальный текст.

## Жизненный цикл и ограничения

Документ читается при создании оболочки. Новое значение `editor.document` или
другой `editor` при обычном повторном рендере не заменяет локальный текст.
Для другой заметки необходимо перемонтирование. В исходном приложении его
обеспечивает `key={activeNote.id}` на родительском `NoteEditor`.

Без `onChange` ввод остаётся в памяти. С обработчиком оболочка выдаёт
NoteDocument после каждой правки. Исходный BlockNote сохраняет собственное
состояние. При закрытии сессии таймер отменяется, её черновик остаётся на диске.

## Самостоятельная проверка

В TextBlockRedactor запустите `npm.cmd run dev`. Под исходной демонстрацией
появился раздел «Подключение через editor». Кнопки переключают текстовые
абзацы, пустую и другую заметку; JSON показывает исходный `editor.document`,
который не должен меняться от локального ввода.

В целевом приложении пользователь проверяет:

1. Подготовленную заметку только с простыми абзацами: весь текст, порядок и
   пустые абзацы должны совпадать с документом исходного `editor`.
2. Сохранение ID: у отображаемых абзацев атрибут `data-block-id` должен совпадать
   с исходным `id`. Несколько текстовых фрагментов отображаются одним абзацем.
3. Смену заметки: после перемонтирования виден новый документ без старого текста.
4. Пустую заметку: отображается доступный для ввода пустой абзац.
5. В режиме сохранения изменить один блок и дождаться PUT. Затем изменить блоки
   2 и 6 из 10 в пределах секунды. В одном POST должны быть DELETE пяти ID и
   CREATE пяти блоков с прежними ID между блоками 1 и 7.

Локальные тесты с jsdom не подтверждают работу реального экземпляра BlockNote
в приложении. Браузерную проверку агент не выполняет.
