# React + TypeScript + Vite

## Разработка по OpenSpec

Установка зависимостей: `npm.cmd ci`.
Локальный CLI запускается через `npm.cmd run spec -- <аргументы>`;
обёртка отключает телеметрию.

- `$openspec-propose <описание>` — подготовить предложение, требования, дизайн и задачи.
- `$openspec-apply-change <имя>` — реализовать согласованное изменение.
- `$openspec-archive-change <имя>` — архивировать завершённое изменение.

В командах навыков заменяйте `openspec <аргументы>` на
`npm.cmd run spec -- <аргументы>`. Если навыки не появились в Codex,
откройте новый чат проекта.

Редактор на Tiptap/ProseMirror поддерживает обычные абзацы и подготовленные
блоки картинок. Enter разделяет абзац, Backspace объединяет соседние абзацы.
Вставка использует обычный текст, переносы строк образуют абзацы.
Демонстрация работает в памяти. Приложение может подключить черновики и отправку блоков через модуль трансфера.

Артефакты хранятся в [openspec/](openspec/), навыки Codex — в `.agents/skills/`.
Список изменений: `npm.cmd run spec -- list`.
Проверяйте только затронутую область; полный quality gate и браузерные проверки
требуют отдельной явной команды пользователя. Коммиты пользователь делает вручную.

## Контракт редактора

Публичный компонент и типы экспортируются из [src/editor/index.ts](src/editor/index.ts).
`initialContent: NoteDocument` применяется один раз при создании редактора.
`onChange(document)` получает полный актуальный снимок после изменения содержимого,
без задержки. Начальная загрузка и перемещение курсора callback не вызывают.
Для загрузки другой заметки перемонтируйте компонент, например с новым React key.

Подготовленный вход — упорядоченный массив блоков с уникальными UUID v7.
Абзац имеет следующий формат.

```ts
{
  id: '019f0000-0000-7000-8000-000000000001',
  type: 'paragraph',
  props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'text', text: 'Привет', styles: {} }],
  children: [],
}
```

Входное content допускает несколько текстовых фрагментов или пустой массив;
выход объединяет текст в один элемент, включая пустую строку.
Загруженные ID и порядок сохраняются. При Enter ID остаётся у первого фрагмента,
второй получает новый UUID v7. При объединении остаётся ID предыдущего абзаца.
Пустой вход создаёт один пустой абзац с UUID v7.

Блок `image` содержит `id`, `type: 'image'`, `props: { url: string }`
и `children: []`. Пустой `props.url` показывает заглушку, непустой
хранит идентификатор файла. Для показа сохранённой картинки приложение
предоставляет адрес по этому ID.

Конвертер [noteDocumentConverter.ts](src/editor/model/noteDocumentConverter.ts)
не зависит от React, DOM или транспорта. HTTP, авторизация, серверные DTO и
преобразование NoteDocument в серверный протокол принадлежат интеграции приложения,
которое использует редактор. Их замена не требует изменения редактора при
сохранении поддерживаемой модели документа. Поддерживаемые типы документа
ограничены обычными абзацами и картинками верхнего уровня.

## Подключение через blocks

Оболочка `TextBlockRedactor` экспортируется из [src/integration/index.ts](src/integration/index.ts).
Передайте идентификатор заметки и уже загруженный массив блоков.

```tsx
<TextBlockRedactor noteId={note.id} blocks={note.blocks} />
```

Для сохранения передайте `deliver` и при необходимости `onIssue`. Оболочка
управляет сессией по `noteId`. `onInitialDocument` получает нормализованный
исходный снимок, а `onChange` получает снимки после правок. При `blocks={[]}`
исходный снимок пуст, а редактор показывает абзац с UUID v7. Подробнее о
поддерживаемых блоках и сохранении — в [инструкции подключения](docs/blocknote-view-integration.md).

## Ручная проверка

Пользователь может запустить `npm.cmd run dev` (команда автоматически открывает браузер).
В демонстрации JSON под редактором показывает текущие внешние блоки.
Под ним панель «Последний запрос после паузы» показывает метод, путь и тело
последней отправки в локальный клиент. Весь пример работает в памяти.

1. Изменить текст: ID абзаца сохраняется, текст обновляется в JSON.
2. Нажать Enter в середине и начале абзаца: первый фрагмент сохраняет ID,
   второй получает новый UUID v7.
3. Нажать Backspace в начале второго абзаца: текст объединяется, остаётся ID первого.
4. Вставить несколько строк с форматированием: появляются обычные абзацы без стилей.
5. Выделить всё и удалить: остаётся пустой абзац с ID, можно продолжить ввод.
6. Переместить курсор без ввода: содержимое JSON не меняется.

Чтобы проверить трансфер, исправьте текст одного абзаца и подождите секунду.
Появится `PUT /blocks/{id}` с полным блоком. Затем выделите всю заметку
через Ctrl+A или мышью в верхнем редакторе и удалите содержимое. После
паузы появится `POST /blocks/operations` с удалением старых ID и созданием
пустого абзаца с новым ID. Наберите текст в этом абзаце и подождите секунду:
панель покажет PUT для нового ID. Если начать ввод до первой паузы, POST
сразу будет содержать набранный текст.

Браузерная проверка агентом не выполнялась по правилу проекта. Unit-проверки
чистых преобразований и ID не подтверждают UI, клавиатурную интеграцию и onChange.

Отдельный [интеграционный тест HTML-вставки](src/editor/tests/htmlPaste.test.ts)
проверяет в Node с jsdom, что чужой UUID v7 из HTML не попадает во внешний документ.
Он использует настоящий путь вставки Tiptap/ProseMirror, но не проверяет React UI
и поведение реального браузера.

## Исходный шаблон

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
