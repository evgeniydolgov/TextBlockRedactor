# Design

## Context

Из корня TextBlockRedactor через API TypeScript 5.9.3 прочитаны фактические `compilerOptions` из `Zametki/scom-web-notes/tsconfig.json`. Для разовой диагностики использован установленный там компилятор в режиме чтения. Корень разрешения путей, зависимости и все 138 файлов .ts и .tsx взяты из текущего проекта, область включения ограничена `src/TextBlockEditor`. Вывод файлов отключён. Получено 74 ошибки в 36 файлах. Локальный TypeScript 6.0.3 с `--noEmit -p tsconfig.app.json` прошёл.

| Код | Количество | Место и способ исправления |
| --- | ---: | --- |
| TS7030 | 68 | Проверить ветви функций, эффектов и обработчиков. Явно вернуть прежнее значение отсутствующего результата, включая отсутствие очистки эффекта. Сохранить семантику остановки обходов и обработки событий. |
| TS4114 | 2 | В `editor/blockActions/moveBlock.ts` отметить `getMap` и статический `fromJSON` как переопределения членов `Step`. |
| TS2322 | 1 | В `editor/paragraph/model.ts` получить типизированное значение `textAlignment` после проверки допустимых вариантов. |
| TS2345 | 2 | В `editor/codeBlock/model.ts` сузить тип свойств блока до передачи в функцию. В `editor/htmlPaste/parseHtml.ts` явно различать правила тегов и стилей ProseMirror. |
| TS2698 | 1 | В `editor/textBlock/model.ts` подтвердить объектный тип перед разворачиванием свойств. |

Оба профиля включают `strict`, `isolatedModules` и `verbatimModuleSyntax`. У принимающего приложения включены `noImplicitReturns` и `noImplicitOverride`, но явно выключены `strictNullChecks` и `noImplicitAny`. Локально последние две проверки действуют через `strict`. Сужения типов должны работать в обоих режимах, включая отсутствующие и некорректные данные.

## Goals / Non-Goals

- Обеспечить компиляцию всей папки в обоих профилях, сохранить единый вход и подключить существующие совместимые методы напрямую.
- Сохранить модель документа, UUID, форматы блоков и запросов, очередь сохранения, восстановление черновиков, обработку файлов и поведение интерфейса.
- Исключить изменения соседнего приложения, новые адаптеры, импорты его типов и зависимость редактора от `@blocknote/core`.

## Decisions

### Два независимых компилятора в проверках переносимости

Сохранить текущий `typescript` и добавить в корневые devDependencies точный псевдоним `typescript-host: npm:typescript@5.9.3` с фиксацией в lock-файле. В Vitest загружать компиляторы по имени пакета и проверять версию второго. Для локальной сборки обеспечить запуск именно основного TypeScript, если обе установки претендуют на команду `tsc`. Запуск одного компилятора с двумя наборами флагов пропустит различия версий.

Рядом с `tests/portability/consumerTypes.test.ts` хранить самостоятельный JSON-профиль с полным набором `compilerOptions` принимающего приложения. Разбирать через `parseJsonConfigFileContent` относительно корня проекта с `include` для всех `src/TextBlockEditor/**/*.ts` и `**/*.tsx` внутри этой же папки. Профиль не наследует локальный tsconfig. Сохраняются указанные выше флаги, `target: es2024`, библиотеки ES2024 и DOM с DOM.Iterable, ESNext, bundler, react-jsx, `src/* → ./src/*`, vite/client, noEmit и остальные фактические параметры.

Расширить существующий механизм виртуального потребителя. Для 5.9.3 передать в программу все найденные файлы и виртуальный TSX потребителя. Проверять непустой охват, наличие входа, ошибки конфигурации и все диагностики до генерации с именем файла, строкой и кодом. Сохранить отдельную проверку графа импортов на локальном компиляторе и тесты границ модуля. Общий пример прямого подключения проверять в обоих профилях. Для старых типов в тесте достаточно локальных структурных заменителей и объявлений функций с результатом `Promise<unknown>`. Запуск из корня через `npx --no-install vitest run tests/portability`.

### Один источник типов

В `transfer/restDelivery.ts` выделить типы из текущих сигнатур. В `transfer/index.ts` и `TextBlockEditor/index.ts` добавить только реэкспорты типов. Реализация доставки остаётся прежней.

```ts
export type EditorBlockUpdate = NoteBlock & { noteId: string }
export type EditorBlocksOperations = {
  noteId: string
  operations: BlockOperation[]
}

export type BlocksClient = {
  updateBlock(id: string, block: EditorBlockUpdate): Promise<unknown>
  updateBlocksOperations(request: EditorBlocksOperations): Promise<unknown>
}
```

### Пример интеграции на переходный период

Только в документации принимающей стороны показать расширение параметров общих методов. Здесь `Block` принадлежит BlockNote, `BlocksOperationsRequest` принадлежит приложению. `Promise<any>` отражает его существующие сигнатуры. В реализации редактора и тестах такое ослабление типов исключено.

```ts
import type {
  EditorBlockUpdate,
  EditorBlocksOperations,
} from 'src/TextBlockEditor'

export const updateBlock = (
  blockId: string,
  data: Block | EditorBlockUpdate,
): Promise<any> => {
  // Существующая реализация API
}

export const updateBlocksOperations = (
  data: BlocksOperationsRequest | EditorBlocksOperations,
): Promise<any> => {
  // Существующая реализация API
}
```

При стабильных импортированных методах создать доставку один раз на уровне модуля. В компоненте передать её через свойство.

```tsx
import { createRestDelivery, TextBlockRedactor } from 'src/TextBlockEditor'

const deliver = createRestDelivery({
  updateBlock,
  updateBlocksOperations,
});

// В разметке компонента
<TextBlockRedactor
  noteId={activeNote.id}
  blocks={activeNote.blocks}
  editable={isEditable}
  deliver={deliver}
  storage={NoteLocalStorage}
  fileService={fileService}
/>
```

Объединения расширяют множество допустимых аргументов. Для этого сценария не нужны `operations.map()`, `Parameters`, приведения или React-хуки.

## Risks / Trade-offs

- Копия настроек может устареть. Документировать версию, источник профиля и ручную сверку при обновлении принимающего приложения. Автоматические тесты работают автономно.
- Явный возврат `false` вместо `undefined` может прервать обход. Сохранить прежние результаты ветвей и проверить затронутые сценарии. Не применять `any`, директивы подавления и необоснованные приведения.
- Типизация методов сама по себе не проверяет содержимое запросов. Сохранить отдельные проверки одиночной правки и пакетных операций.

## Migration Plan

Сначала воспроизвести ошибки постоянной проверкой, затем исправить исходники и расширить экспорты. После проверок обоих профилей обновить инструкции по переносу одной папки. Миграция данных не требуется.
