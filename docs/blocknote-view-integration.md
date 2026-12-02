# Подключение TextBlockRedactor вместо BlockNoteView

`TextBlockRedactor` принимает идентификатор загруженной заметки и её массив
блоков. Он проверяет блоки при открытии и отображает простые абзацы через Tiptap.

## Вход

```tsx
import { TextBlockRedactor } from './integration'

<TextBlockRedactor noteId={note.id} blocks={note.blocks} />
```

Проп `blocks` имеет тип `readonly unknown[]`. Компонент принимает массив
обычных абзацев следующего формата.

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
несколько текстовых фрагментов без стилей. Фрагменты объединяются. Порядок
задаёт массив. Служебные поля `noteId`, `position`, `createdAt` и `updatedAt`
исключаются из нормализованного снимка. Входные блоки остаются неизменными.
При `blocks={[]}` редактор показывает пустой абзац с UUID v7. Исходный снимок
и база трансфера остаются пустыми.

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

В «Заметках» `NoteContent` уже получает `activeNote.id` и `activeNote.blocks`.
Передайте эти значения в ветку `TextBlockRedactor` после загрузки заметки.
Компонент редактируемый. Для режима чтения используйте представление приложения.

## Сохранение через BlocksAgent

Монтируйте компонент ниже в ветке, где загрузка серверных `blocks` завершена,
заметка состоит из поддерживаемых абзацев, `isEditable` и
`ffBlockOperationsEnable` включены. Пустой массив означает загруженную пустую
заметку. В этой ветке сохранением управляет `TextBlockRedactor`.
`useNoteSaveChanges` и `useNoteFunctions` монтируются в ветке BlockNote,
поскольку их эффекты могут самостоятельно сохранять заметку.

Пример для размещения рядом с каталогами `integration/` и `transfer/`:

```tsx
import { useState } from 'react'
import { updateBlock, updateBlocksOperations } from 'src/agents/BlocksAgent'
import { BlocksOperation } from 'src/types/BlockTypes'
import { TextBlockRedactor } from './integration'
import { createRestDelivery, type TransferIssue } from './transfer'

const deliver = createRestDelivery({
  updateBlock,
  updateBlocksOperations: ({ noteId, operations }) => updateBlocksOperations({
    noteId,
    operations: operations.map(op => op.operation === 'DELETE'
      ? { ...op, operation: BlocksOperation.DELETE }
      : { ...op, operation: BlocksOperation.CREATE }),
  }),
})

export function WritableNote({ noteId, blocks }: { noteId: string; blocks: readonly unknown[] }) {
  const [issue, setIssue] = useState<TransferIssue | null>(null)

  return <>
    <TextBlockRedactor
      noteId={noteId}
      blocks={blocks}
      deliver={deliver}
      onInitialDocument={() => setIssue(null)}
      onIssue={setIssue}
    />
    {issue && <p role="alert">{String(issue.error)}</p>}
  </>
}
```

Оболочка создаёт сессию и использует один снимок для показа и базы сравнения.
У пустой заметки подтверждённая база — `[]`. Первый ввод приводит к операции
`CREATE` с UUID v7, который редактор присвоил пустому абзацу при открытии.

После правки трансфер записывает снимок в `localStorage` по умолчанию. Через секунду тишины
трансфер отправляет полный одиночный блок через PUT либо один диапазон через
POST. Ответ относится только к отправленному снимку. Для восстановления позже
можно прочитать `createLocalDraftStore().read(noteId)` из `./transfer`.
Каждая запись содержит `sessionId` и `document`. При новом открытии приложение
показывает серверный документ и сохраняет старый черновик отдельно.

### Обработка ошибок приложением

- `storage` означает сбой доступа к черновику. Текущий снимок доступен трансферу
  в памяти, отправка продолжается. После закрытия вкладки этот снимок может быть потерян.
- `rejected` означает гарантированный отказ без записи. Клиент сообщает о нём,
  отклоняя Promise с `new DeliveryRejected(message)` из `./transfer`.
- `reconcile` означает, что результат доставки неизвестен. Если API сообщает
  о частичном успехе в теле ответа, адаптер клиента отклоняет Promise.

Обёртка передаёт исходный `TransferIssue` через `onIssue`. Управление
восстановлением отправки через `retry()` и `reconcile()` относится к модулю трансфера.

## Жизненный цикл и ограничения

Оболочка читает исходный массив при открытии `noteId`. Изменение массива при
том же `noteId` сохраняет открытый текст. Смена `noteId` открывает новый
снимок и закрывает прежнюю сессию. Размонтирование также закрывает сессию,
отменяя ожидающую отправку и сохраняя неподтверждённый черновик в хранилище.

Без `deliver` ввод остаётся локальным. Необязательный `onInitialDocument`
получает копию нормализованного снимка один раз за открытие. Необязательный
`onChange` получает `NoteDocument` после каждой правки.

## Самостоятельная проверка

В TextBlockRedactor запустите `npm.cmd run dev`. Кнопки переключают примеры
заметок. JSON показывает нормализованный исходный снимок, затем обновляется
после правок. Под ним виден подготовленный запрос спустя секунду после ввода.

В целевом приложении пользователь проверяет:

1. Подготовленную заметку только с простыми абзацами: весь текст, порядок и
   пустые абзацы должны совпадать с исходным массивом блоков.
2. Сохранение ID: у отображаемых абзацев атрибут `data-block-id` должен совпадать
   с исходным `id`. Несколько текстовых фрагментов отображаются одним абзацем.
3. Смену заметки: при новом `noteId` виден её исходный документ.
4. Пустую заметку: до правки виден пустой абзац с UUID v7 и JSON `[]`.
   Первый ввод приводит к `CREATE` с этим же ID.
5. В режиме сохранения изменить один блок и дождаться PUT. Затем изменить блоки
   2 и 6 из 10 в пределах секунды. В одном POST должны быть DELETE пяти ID и
   CREATE пяти блоков с прежними ID между блоками 1 и 7.
