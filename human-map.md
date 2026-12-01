# Карта проекта

Это путеводитель по текущему коду: где искать поведение редактора, формат данных и настройки. Требования живут в OpenSpec; эта карта объясняет устройство реализации. При добавлении модулей или изменении их ответственности обновляйте соответствующий раздел карты.

## Что сейчас умеет приложение

Минимальный редактор на React + TypeScript + Tiptap/ProseMirror: обычный текст, абзацы, разделение по Enter, объединение по Backspace и вставка текста без форматирования. Под редактором показан JSON документа. Данные находятся в памяти; запросов на бэкенд и сохранения нет.

На вход подаются подготовленные обычные абзацы. Поддержка произвольных документов BlockNote, заголовков, файлов, таблиц, вложенности и форматирования пока не реализована.

## Дерево исходников

```text
src/
  main.tsx                         Монтирование React в HTML-страницу
  App.tsx                          Демонстрация: редактор и JSON-превью
  exampleDocument.ts               Подготовленные данные демонстрации
  App.css                          Раскладка демонстрационной страницы
  index.css                        Общие стили страницы
  editor/
    index.ts                       Публичные экспорты компонента и типов
    TextEditor.tsx                 Связь React, экземпляра Tiptap и конвертера
    extensions.ts                  Список подключённых расширений
    PlainParagraph.ts              Абзац с ID и обработкой Enter/Backspace
    plainTextPaste.ts              Вставка обычного текста и переносов строк
    editor.css                     Внешний вид области редактирования
    tests/
      htmlPaste.test.ts            HTML-вставка и изоляция ID из буфера обмена
    model/
      noteDocument.ts              Внешние типы и создание обычного абзаца
      noteDocumentConverter.ts     Преобразование внешних блоков и Tiptap JSON
      tests/
        noteDocumentConverter.test.ts
    identity/
      paragraphIdentity.ts         Чистое правило назначения уникальных ID
      BlockIdentityExtension.ts    Подключение этого правила к ProseMirror
      tests/
        paragraphIdentity.test.ts
```

`src/assets/` и `public/` содержат оставшиеся ресурсы исходного шаблона Vite. Текущий App.tsx не импортирует изображения из src/assets/.

## Откуда начинать чтение

| Вопрос | Файл |
| --- | --- |
| Как редактор используется приложением? | [App.tsx](src/App.tsx) |
| Что можно импортировать из редактора? | [editor/index.ts](src/editor/index.ts) |
| Какие у компонента вход и выход? | [TextEditor.tsx](src/editor/TextEditor.tsx) |
| Как устроен формат данных? | [noteDocument.ts](src/editor/model/noteDocument.ts) |
| Как загрузить блоки в Tiptap и получить обратно? | [noteDocumentConverter.ts](src/editor/model/noteDocumentConverter.ts) |
| Что происходит при Enter и Backspace? | [PlainParagraph.ts](src/editor/PlainParagraph.ts) |
| Как работает вставка нескольких строк? | [plainTextPaste.ts](src/editor/plainTextPaste.ts) |
| Почему ID не дублируются после разделения? | [paragraphIdentity.ts](src/editor/identity/paragraphIdentity.ts) и [BlockIdentityExtension.ts](src/editor/identity/BlockIdentityExtension.ts) |
| Где изменить исходный текст демонстрации? | [exampleDocument.ts](src/exampleDocument.ts) |
| Как проверить редактор вручную? | [README.md](README.md), раздел «Ручная проверка» |

## Как проходят данные

```text
App: exampleDocument (NoteDocument)
  --> TextEditor: initialContent
  --> noteDocumentToTiptap
  --> Tiptap / ProseMirror: внутренний документ

Ввод / Enter / Backspace / вставка
  --> транзакция ProseMirror
  --> BlockIdentityExtension: нормализация ID
  --> TextEditor: onUpdate
  --> tiptapToNoteDocument
  --> onChange(NoteDocument)
  --> App: обновление JSON-превью
```

Содержимое редактируется в Tiptap. React-состояние в App.tsx хранит снимок для превью и не управляет документом редактора. Стартовые данные exampleDocument.ts принадлежат демонстрации рядом с App.tsx и используют только публичный тип NoteDocument из ./editor, без внутренних фабрик редактора.

`initialContent` применяется при создании компонента. Для другой заметки компонент перемонтируют, например меняя React key. `onChange` вызывается после изменения документа без debounce; начальная загрузка и перемещение курсора его не вызывают.

## Два представления документа

**Внешний NoteDocument** — массив BlockNote-совместимых текстовых блоков. У каждого есть UUID v7 в `id`, `type: 'paragraph'`, стандартные `props`, текстовый `content` со `styles: {}` и пустой `children`.

**Внутренний Tiptap JSON** — корневой `doc`, внутри которого находятся `paragraph` с ID в `attrs.id` и текстовыми узлами. Для пустого абзаца текстовый узел не нужен.

Конвертер сохраняет ID и порядок. При экспорте текстовые фрагменты абзаца объединяются в один, включая пустую строку. Загрузка пустого массива создаёт один пустой абзац с новым UUID v7. Экспорт не пересоздаёт ID.

При Enter первый фрагмент сохраняет исходный ID, второй получает новый. При Backspace в начале абзаца остаётся ID предыдущего. `PlainParagraph` выполняет разделение/объединение, а плагин идентичности исправляет отсутствующие и повторяющиеся ID перед уведомлением приложения.

## Расширения Tiptap

Явный набор находится в [extensions.ts](src/editor/extensions.ts).

| Расширение | Откуда | Назначение |
| --- | --- | --- |
| Document | `@tiptap/extension-document` | Корневой узел документа |
| PlainParagraph | Наше расширение `@tiptap/extension-paragraph` | Абзац, атрибут ID, команды Enter и Backspace |
| Text | `@tiptap/extension-text` | Текстовые узлы внутри абзаца |
| BlockIdentityExtension | Наше расширение `@tiptap/core` | Плагин ProseMirror, нормализующий ID после изменения документа |

`plainTextPaste.ts` подключён через `editorProps.handlePaste`, а не как расширение. Кроме явно перечисленного набора, Tiptap core предоставляет базовую инфраструктуру, в том числе клавиатурные команды. StarterKit и отдельные расширения форматирования не подключены; расширение истории undo/redo в текущем наборе отсутствует.

## Библиотеки и инструменты

Версии и зависимости зафиксированы в [package.json](package.json) и package-lock.json.

| Библиотека / инструмент | Для чего используется |
| --- | --- |
| React / ReactDOM 19 | Компоненты, отображение интерфейса и монтирование приложения |
| TypeScript | Типы компонента, документа и внутренней интеграции |
| `@tiptap/react` 3.35.1 | `useEditor` и `EditorContent` для React |
| `@tiptap/core` 3.35.1 | Механизм расширений и тип JSONContent |
| `@tiptap/pm` 3.35.1 | Доступ к ProseMirror: команды, транзакции, выделение и плагины |
| Document / Paragraph / Text 3.35.1 | Минимальная схема содержимого |
| uuid 14.0.2 | Генерация UUID v7 для новых абзацев |
| Vite / `@vitejs/plugin-react` | Сервер разработки и сборка React-приложения |
| Vitest 5.1.2 | Unit-тесты конвертера и ID, интеграционный тест HTML-вставки |
| jsdom | DOM-эмуляция в Node для проверки HTML-вставки без браузера |
| Oxlint | Настроенный в проекте линтер |
| `@fission-ai/openspec` 1.13.1 | CLI для требований, планирования, задач и архивации изменений |

ProseMirror используется через @tiptap/pm. Пакет BlockNote не установлен: совместимость реализована на уровне текстового формата данных. Наличие пакета в зависимостях не означает, что все его возможности подключены к редактору.

## Граница редактора и будущего бэкенда

Приложение использует публичные экспорты src/editor/index.ts. Редактор не импортирует сервисы приложения, HTTP-клиент, серверные DTO, авторизацию или хранилище.

Если появится сохранение, приложение сможет получать NoteDocument через onChange, преобразовывать его своим адаптером и отправлять своим транспортом. При смене серверного протокола меняется внешний адаптер, при смене HTTP-клиента — транспорт. При сохранении поддерживаемой модели документа код редактора и конвертер Tiptap ↔ NoteDocument менять не требуется. Эти адаптеры пока не реализованы.

## Конфигурация и OpenSpec

| Путь | Назначение |
| --- | --- |
| [index.html](index.html) | HTML-точка входа с контейнером React |
| [vite.config.ts](vite.config.ts) | React-плагин, адрес 127.0.0.1:3000; dev-сервер автоматически открывает браузер |
| [vitest.config.ts](vitest.config.ts) | Unit-файлы работают в Node; тест HTML-вставки использует jsdom, без dev-сервера |
| [tsconfig.app.json](tsconfig.app.json) | TypeScript для кода приложения |
| [tsconfig.node.json](tsconfig.node.json) | TypeScript для конфигурации Vite |
| [tsconfig.json](tsconfig.json) | Ссылки на конфигурации TypeScript |
| [.oxlintrc.json](.oxlintrc.json) | Правила линтера |
| [openspec/config.yaml](openspec/config.yaml) | Контекст проекта и схема работы OpenSpec |
| [openspec/changes/](openspec/changes/) | Предложения, дизайн, delta-спецификации и задачи изменений; архив находится здесь же в archive/ после архивации |
| `openspec/specs/` | Основные требования, обновляемые при архивации change |
| [.agents/skills/](.agents/skills/) | Навыки OpenSpec для Codex |
| [scripts/openspec.mjs](scripts/openspec.mjs) | Запуск локального CLI с отключённой телеметрией |

Сейчас первое изменение называется `create-minimal-text-editor`. Его proposal объясняет цель, specs — поведение, design — технические решения, tasks — ход реализации. Актуальный статус смотрят через `npm.cmd run spec -- list`; после архивации артефакты ищут в openspec/changes/archive/.

## Где проходят проверки

[Тест конвертера](src/editor/model/tests/noteDocumentConverter.test.ts) проверяет текст, ID, порядок, стандартные поля и пустые абзацы. [Тест идентичности](src/editor/identity/tests/paragraphIdentity.test.ts) проверяет чистое правило нормализации ID. Эти тесты не запускают интерфейс и не подтверждают работу клавиатуры или onChange в браузере.

[Тест HTML-вставки](src/editor/tests/htmlPaste.test.ts) проверяет путь вставки через Tiptap/ProseMirror и выгрузку документа в DOM-эмуляции jsdom. Чужой валидный UUID v7 из data-block-id не должен попасть в результат. Это интеграционная проверка движка, а не React-компонента или поведения браузера.

Документацию проверяют чтением и проверкой локальных ссылок. При изменении логики запускают только относящиеся к ней проверки; работу с тестами выполняет Sol. Полный quality gate и браузерные проверки агент запускает только по отдельной явной команде пользователя. Коммиты и изменения индекса пользователь выполняет вручную.
