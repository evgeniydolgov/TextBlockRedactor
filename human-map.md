# Карта проекта

Это путеводитель по текущему коду: где искать поведение редактора, формат данных и настройки. Требования живут в OpenSpec; эта карта объясняет устройство реализации. При добавлении модулей или изменении их ответственности обновляйте соответствующий раздел карты.

## Что сейчас умеет приложение

Минимальный редактор на React + TypeScript + Tiptap/ProseMirror поддерживает обычный текст, разделение абзацев по Enter, объединение по Backspace и текстовую вставку. Демонстрация показывает JSON в памяти. Для подключения к приложению есть модуль трансфера, который сохраняет черновики и отправляет изменившиеся блоки через переданные сетевые функции.

На вход подаются подготовленные обычные абзацы. Оболочка TextBlockRedactor также принимает существующий объект editor и отображает начальный снимок editor.document. Она не записывает локальные правки обратно в этот объект. Поддержка произвольных документов BlockNote, заголовков, файлов, таблиц, вложенности и форматирования пока не реализована.

## Дерево исходников

```text
src/
  main.tsx                         Монтирование React в HTML-страницу
  App.tsx                          Демонстрации ядра и подключения через editor
  demo/
    TransferDemo.tsx               Верхний редактор, полный JSON и последний REST-запрос
    memoryStorage.ts               Хранилище в памяти для черновика демо и тестов
  exampleDocument.ts               Подготовленные данные демонстрации
  exampleEditors.ts                Объекты editor для обычной, пустой и другой заметки
  App.css                          Раскладка демонстрационной страницы
  index.css                        Общие стили страницы
  integration/
    index.ts                       Экспорты оболочки и структурных типов входа
    TextBlockRedactor.tsx           Чтение при монтировании и необязательный onChange
    editorDocument.ts              Сборка отдельного снимка NoteDocument
    validateEditorParagraphs.ts    Проверка входного документа, формы абзацев и ID
    tests/
      editorDocument.test.ts       Структурный вход, ошибки и независимость снимка
      TextBlockRedactor.test.tsx    Монтирование React/Tiptap и изоляция локального ввода в jsdom
  transfer/
    index.ts                       Публичный API сессии, адаптеров и типов
    diffBlocks.ts                  Общие префикс и суффикс, границы замены
    localDraftStore.ts             Черновики по ID заметки и сессии в localStorage
    documentTransfer.ts            Таймер 1000 мс, отправка и подтверждение снимков
    restDelivery.ts                PUT и пакет DELETE/CREATE для BlocksAgent
    tests/                         Сравнение, подготовка запросов, черновики и таймеры
  editor/
    index.ts                       Публичные экспорты компонента и типов
    TextEditor.tsx                 Связь React, экземпляра Tiptap и конвертера
    extensions.ts                  Список подключённых расширений
    paragraph/
      PlainParagraph.ts            Атрибут ID и подключение Enter/Backspace
      paragraphCommands.ts         Разделение и объединение абзацев
    plainTextPaste.ts              Вставка обычного текста и переносов строк
    editor.css                     Внешний вид области редактирования
    tests/
      htmlPaste.test.ts            HTML-вставка и изоляция ID из буфера обмена
      paragraphKeyboard.test.ts   Enter, Backspace и сохранение ID в редакторе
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
| Как принять существующий editor вместо BlockNoteView? | [TextBlockRedactor.tsx](src/integration/TextBlockRedactor.tsx), [адаптер](src/integration/editorDocument.ts) |
| Как перенести оболочку и проверить подключение? | [Инструкция](docs/blocknote-view-integration.md) |
| Как устроен формат данных? | [noteDocument.ts](src/editor/model/noteDocument.ts) |
| Как загрузить блоки в Tiptap и получить обратно? | [noteDocumentConverter.ts](src/editor/model/noteDocumentConverter.ts) |
| Что происходит при Enter и Backspace? | [Команды абзацев](src/editor/paragraph/paragraphCommands.ts), [подключение клавиш](src/editor/paragraph/PlainParagraph.ts) |
| Как работает вставка нескольких строк? | [plainTextPaste.ts](src/editor/plainTextPaste.ts) |
| Почему ID не дублируются после разделения? | [paragraphIdentity.ts](src/editor/identity/paragraphIdentity.ts) и [BlockIdentityExtension.ts](src/editor/identity/BlockIdentityExtension.ts) |
| Где изменить исходный текст демонстрации? | [exampleDocument.ts](src/exampleDocument.ts) |
| Как проверить редактор вручную? | [README.md](README.md), раздел «Ручная проверка» |

### Маршруты отладки

| Симптом | Где правило | Откуда вызывается | Проверка |
| --- | --- | --- | --- |
| После Enter повторился или сменился ID | [Назначение ID](src/editor/identity/paragraphIdentity.ts) сохраняет первый экземпляр ID и выдаёт новый для повтора | [Привязка Enter](src/editor/paragraph/PlainParagraph.ts) вызывает [команду разделения](src/editor/paragraph/paragraphCommands.ts). [Плагин](src/editor/identity/BlockIdentityExtension.ts), зарегистрированный в [extensions.ts](src/editor/extensions.ts), нормализует ID после правки | [Тест клавиш](src/editor/tests/paragraphKeyboard.test.ts) и [тест нормализации](src/editor/identity/tests/paragraphIdentity.test.ts) |
| При загрузке отклонён блок | [Валидатор](src/integration/validateEditorParagraphs.ts) проверяет ID, тип, свойства и текст | [Оболочка](src/integration/TextBlockRedactor.tsx) читает документ через [адаптер](src/integration/editorDocument.ts) | [Тест адаптера](src/integration/tests/editorDocument.test.ts) |
| В пустой заметке нет абзаца | `noteDocumentToTiptap` создаёт первый абзац с новым UUID v7. [Конвертер](src/editor/model/noteDocumentConverter.ts) | [TextEditor](src/editor/TextEditor.tsx) вызывает конвертер при первой загрузке | [Тест конвертера](src/editor/model/tests/noteDocumentConverter.test.ts) и [тест оболочки](src/integration/tests/TextBlockRedactor.test.tsx) |
| В выгрузке пропал текст или изменился ID | `tiptapToNoteDocument` собирает текст и переносит ID в выходной формат. [Конвертер](src/editor/model/noteDocumentConverter.ts) | [TextEditor](src/editor/TextEditor.tsx) вызывает конвертер в `onUpdate` перед передачей снимка в `onChange` | [Тест конвертера](src/editor/model/tests/noteDocumentConverter.test.ts) |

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
  --> TransferDemo: обновление JSON документа и session.update
  --> после 1000 мс тишины: сравнение с подтверждённым снимком
  --> REST-адаптер и клиент в памяти: метод, путь и тело последнего запроса
```

Содержимое редактируется в Tiptap. [TransferDemo](src/demo/TransferDemo.tsx) хранит снимок для превью и подключает сессию к локальному клиенту. Панель «Последний запрос после паузы» сохраняет предыдущий пакет до следующей отправки. Локальное подтверждение делает отправленный снимок базой для следующего сравнения. Стартовые данные находятся в exampleDocument.ts.

`initialContent` применяется при создании компонента. Для другой заметки компонент перемонтируют, например меняя React key. `onChange` вызывается после изменения документа без debounce; начальная загрузка и перемещение курсора его не вызывают.

### Подключение через editor

```text
Существующий editor.document
  --> TextBlockRedactor: editor (чтение при монтировании)
  --> editorDocumentToNoteDocument
      --> validateEditorParagraphs: проверка входа
      --> сборка отдельного снимка
  --> TextEditor: initialContent
  --> Tiptap / ProseMirror

Локальный ввод --> TextEditor.onChange --> TextBlockRedactor.onChange (если передан)
```

Вход EditorDocumentSource требует только readonly document: unknown; дополнительные методы существующего экземпляра не вызываются. Адаптер сохраняет ID, текст и порядок, объединяет текстовые фрагменты, игнорирует серверные поля и отклоняет неподдерживаемые документы с понятной ошибкой. Исходные данные не мутируются. Новые снимки editor.document не отслеживаются; смена заметки требует перемонтирования. Ядро src/editor не зависит от BlockNote.

В App.tsx отдельная демонстрация использует объекты из exampleEditors.ts. JSON в этом разделе показывает входной документ, а не локальные правки. Исходная демонстрация ядра выше по-прежнему обновляет свой JSON через onChange.

Разработка и изменения выполняются только внутри TextBlockRedactor. Другие проекты разрешено читать как контекст. Перенос компонента в приложение и проверку в браузере пользователь выполняет самостоятельно по инструкции docs/blocknote-view-integration.md.

## Два представления документа

**Внешний NoteDocument** — массив BlockNote-совместимых текстовых блоков. У каждого есть UUID v7 в `id`, `type: 'paragraph'`, стандартные `props`, текстовый `content` со `styles: {}` и пустой `children`.

**Внутренний Tiptap JSON** — корневой `doc`, внутри которого находятся `paragraph` с ID в `attrs.id` и текстовыми узлами. Для пустого абзаца текстовый узел не нужен.

Конвертер сохраняет ID и порядок. При экспорте текстовые фрагменты абзаца объединяются в один, включая пустую строку. Загрузка пустого массива создаёт один пустой абзац с новым UUID v7. Экспорт не пересоздаёт ID.

При Enter первый фрагмент сохраняет исходный ID, второй получает новый. При Backspace в начале абзаца остаётся ID предыдущего. `PlainParagraph` привязывает команды разделения и объединения к клавишам. Плагин идентичности исправляет отсутствующие и повторяющиеся ID перед уведомлением приложения.

## Расширения Tiptap

Явный набор находится в [extensions.ts](src/editor/extensions.ts).

| Расширение | Откуда | Назначение |
| --- | --- | --- |
| Document | `@tiptap/extension-document` | Корневой узел документа |
| PlainParagraph | Наше расширение `@tiptap/extension-paragraph` | Абзац, атрибут ID и привязка клавиш к командам |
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
| Vitest 5.1.2 | Unit-тесты конвертера, ID и входного адаптера, интеграционные тесты вставки и оболочки |
| jsdom | DOM-эмуляция в Node для проверки HTML-вставки без браузера |
| Oxlint | Настроенный в проекте линтер |
| `@fission-ai/openspec` 1.13.1 | CLI для требований, планирования, задач и архивации изменений |

ProseMirror используется через @tiptap/pm. Пакет BlockNote не установлен: совместимость реализована на уровне текстового формата данных. Наличие пакета в зависимостях не означает, что все его возможности подключены к редактору.

## Сменные модули

Приложение выбирает реализацию дополнительной возможности в месте подключения редактора. Модуль использует документированный публичный контракт: команды, данные или события, которые нужны этой возможности. Ядро отвечает за допустимость изменений, правила редактирования и назначение ID. При замене реализации с тем же контрактом меняются сам модуль и его подключение.

Будущий пример — меню вставки блоков. Меню управляет списком вариантов, поиском и оформлением. Оно передаёт выбранный тип через публичную команду вставки. Ядро проверяет возможность вставки, определяет позицию и назначает ID. Чтобы заменить меню своим, приложение подключит другую реализацию к той же команде. Меню и его конкретный интерфейс запланированы отдельно.

## Сохранение блоков

Приложение использует публичные экспорты src/editor/index.ts для ядра и src/integration/index.ts для оболочки TextBlockRedactor. Редактор не импортирует сервисы приложения, HTTP-клиент, серверные DTO, авторизацию или хранилище.

Приложение создаёт сессию из ID заметки, серверного снимка и адаптера доставки, затем передаёт `transfer.update` в оболочку. Сессия сразу пишет локальный черновик. После 1000 мс тишины она сравнивает последний снимок с подтверждённым. Успех запроса подтверждает только отправленную редакцию. [Публичный API](src/transfer/index.ts) · [Сессия и таймер](src/transfer/documentTransfer.ts) · [Хранилище](src/transfer/localDraftStore.ts)

Одна правка существующего абзаца даёт PUT полного блока. Несколько правок или изменение структуры дают один POST с заменой непрерывного диапазона. Для правок 2 и 6 из 10 в пакет входят ID и тела блоков 2–6, а ID 1 и 7 задают позицию вставки. При чистой вставке или удалении пакет содержит одну операцию. [Сравнение](src/transfer/diffBlocks.ts) · [REST-адаптер](src/transfer/restDelivery.ts)

При потере ответа трансфер хранит черновик и ждёт свежую серверную базу для пересчёта. При повторном открытии исходный документ предоставляет сервер, прежний черновик можно отдельно прочитать из хранилища. [Подключение и обработка ошибок](docs/blocknote-view-integration.md)

## Конфигурация и OpenSpec

| Путь | Назначение |
| --- | --- |
| [index.html](index.html) | HTML-точка входа с контейнером React |
| [vite.config.ts](vite.config.ts) | React-плагин, адрес 127.0.0.1:3000; dev-сервер автоматически открывает браузер |
| [vitest.config.ts](vitest.config.ts) | Unit-файлы работают в Node. Тесты клавиш, HTML-вставки и оболочки используют jsdom |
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

[Тест клавиш](src/editor/tests/paragraphKeyboard.test.ts) проверяет команды Enter и Backspace через подключённое расширение Tiptap в jsdom. Он проверяет текст и ID блоков при разделении и объединении.

Документацию проверяют чтением и проверкой локальных ссылок. При изменении логики запускают только относящиеся к ней проверки; работу с тестами выполняет Sol. Полный quality gate и браузерные проверки агент запускает только по отдельной явной команде пользователя. Коммиты и изменения индекса пользователь выполняет вручную.

[Тест адаптера](src/integration/tests/editorDocument.test.ts) проверяет вход editor.document, текст, ID, порядок, ошибки неподдерживаемых данных и отсутствие мутации. [Тест оболочки](src/integration/tests/TextBlockRedactor.test.tsx) монтирует React и настоящий TextEditor в jsdom; проверяет отображение, перемонтирование и изоляцию локального ввода. Он не использует реальный BlockNote. Для текущего этапа подключение в целевом приложении и браузерная проверка остаются за пользователем.
