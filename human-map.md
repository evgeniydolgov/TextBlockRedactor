# Карта проекта

Карта показывает, где живут правила редактирования, открытие заметки, работа с файлами и сохранение. Действующее поведение описано в [OpenSpec](openspec/specs/), примеры подключения — в [инструкции интеграции](docs/blocknote-view-integration.md).

## Границы модулей

Весь рабочий код для установки в приложении находится в `src/TextBlockEditor/`.
Единственный публичный вход для интеграции — [index.ts](src/TextBlockEditor/index.ts).
Внешние зависимости предоставляет принимающее приложение.

| Область | Точка входа и ответственность |
| --- | --- |
| Редактор | [editor/index.ts](src/TextBlockEditor/editor/index.ts) экспортирует `TextEditor` и типы документа. [TextEditor.tsx](src/TextBlockEditor/editor/TextEditor.tsx) монтирует Tiptap, подключает события ввода и публикует снимки после транзакций. [extensions.ts](src/TextBlockEditor/editor/extensions.ts) определяет схему и расширения. |
| Модель | [noteDocument.ts](src/TextBlockEditor/editor/model/noteDocument.ts) регистрирует допустимые типы блоков, проверяет общую форму, уникальность UUID v7 и пустой `children`. [Конвертер](src/TextBlockEditor/editor/model/noteDocumentConverter.ts) переводит внешний массив в Tiptap JSON и обратно. |
| Абзац | [editor/paragraph](src/TextBlockEditor/editor/paragraph/) владеет моделью абзаца, узлом и командами Enter/Backspace. [plainTextPaste.ts](src/TextBlockEditor/editor/plainTextPaste.ts) обрабатывает обычную текстовую вставку. |
| Форматирование текста | [editor/inlineText](src/TextBlockEditor/editor/inlineText/) владеет форматом фрагментов и командами редактора. [Палитра](src/TextBlockEditor/editor/inlineText/colorPalette.ts) задаёт оттенки для marks и образцов, а [цветовые кнопки](src/TextBlockEditor/editor/inlineText/InlineColorControls.tsx) управляют меню и фокусом. |
| Панель форматирования | [FormattingToolbar.tsx](src/TextBlockEditor/editor/formattingToolbar/FormattingToolbar.tsx) подключает один компонент в шапке или у выделения. [items.ts](src/TextBlockEditor/editor/formattingToolbar/items.ts) задаёт порядок и подписи кнопок внутри групп. [useFormattingCommands.ts](src/TextBlockEditor/editor/useFormattingCommands.ts) связывает панель с командами редактора. |
| Ссылки | [editor/link](src/TextBlockEditor/editor/link/) владеет проверкой адреса, созданием ссылки на выделении, правкой сохранённой строки, формой и открытием. [Inline-содержимое](src/TextBlockEditor/editor/inlineText/content.ts) связывает ссылки и текстовые фрагменты в снимке блока. |
| Заголовок | [editor/heading](src/TextBlockEditor/editor/heading/) владеет проверкой уровня, форматом блока, узлом и переходом в абзац по Enter. |
| Тип текстового блока | [textBlockType.ts](src/TextBlockEditor/editor/blockType/textBlockType.ts) вычисляет подходящие блоки по выделению и применяет преобразование одной транзакцией. [TextBlockTypeSelector.tsx](src/TextBlockEditor/editor/blockType/TextBlockTypeSelector.tsx) показывает состояние на общей панели форматирования. |
| Буфер обмена | [clipboard](src/TextBlockEditor/editor/clipboard/) владеет собственным форматом копирования и порядком форматированной вставки. [htmlPaste](src/TextBlockEditor/editor/htmlPaste/) и [markdownPaste](src/TextBlockEditor/editor/markdownPaste/) преобразуют внешнюю разметку в узлы редактора. |
| Оформление и режим просмотра | [appearance.ts](src/TextBlockEditor/editor/appearance.ts) определяет тему экземпляра, [appearance.module.css](src/TextBlockEditor/editor/appearance.module.css) задаёт палитры, [TextEditor.module.css](src/TextBlockEditor/editor/TextEditor.module.css) задаёт раскладку полотна. [editability.ts](src/TextBlockEditor/editor/editability.ts) предоставляет состояние редактирования представлениям блоков. |
| Боковые меню | [BlockHandles.tsx](src/TextBlockEditor/editor/blockHandles/BlockHandles.tsx) выбирает цель по наведению и держит открытым одно меню. [BlockMenu.tsx](src/TextBlockEditor/editor/blockHandles/BlockMenu.tsx) отвечает за позиционирование, фокус и навигацию в обоих меню. |
| Меню вставки блока | [BlockInsertMenu.tsx](src/TextBlockEditor/editor/blockInsertMenu/BlockInsertMenu.tsx) показывает свой список и передаёт тип и цель команде [insertBlock.ts](src/TextBlockEditor/editor/blockType/insertBlock.ts). Команда владеет правилами создания блока, выбора позиции и UUID. |
| Меню действий блока | [BlockActionsMenu.tsx](src/TextBlockEditor/editor/blockActionsMenu/BlockActionsMenu.tsx) хранит русские пункты и палитру фона. [Команды блока](src/TextBlockEditor/editor/blockActions/commands.ts) находят цель по UUID, удаляют блок или меняют его фон. |
| Продолжение ввода | [TrailingRow.tsx](src/TextBlockEditor/editor/trailingRow/TrailingRow.tsx) занимает свободную область полотна ниже блоков. Команда `continueDocument` передаёт последний блок в действующую команду вставки. Та фокусирует пустой абзац или создаёт новый. |
| Изображение | [editor/image](src/TextBlockEditor/editor/image/) владеет моделью, узлом и представлением картинки и разбирает изображения во вставленном HTML. |
| Вложение | [editor/file](src/TextBlockEditor/editor/file/) владеет формой блока `file` и его представлением, включая состояния загрузки. |
| Вставка файлов | [editor/attachments](src/TextBlockEditor/editor/attachments/) определяет цель вставки из буфера или при сбросе и передаёт подготовленные источники в общую операцию вставки. |
| Таблица | [editor/table/index.ts](src/TextBlockEditor/editor/table/index.ts) экспортирует модель блока, расширения и обработчик вставки. Модуль преобразует `tableContent`, проверяет геометрию, разбирает HTML, ограничивает размер и редактирует текст ячеек. [insertBlockFragment.ts](src/TextBlockEditor/editor/insertBlockFragment.ts) вставляет таблицы и вложения по общим правилам верхнеуровневых блоков. |
| Идентичность | [blockIdentity.ts](src/TextBlockEditor/editor/identity/blockIdentity.ts) определяет правила UUID v7. [BlockIdentityExtension.ts](src/TextBlockEditor/editor/identity/BlockIdentityExtension.ts) нормализует ID после правок. При разделении ID сохраняется у первого абзаца, при объединении — у предыдущего. |
| Открытие заметки | [integration/index.ts](src/TextBlockEditor/integration/index.ts) экспортирует `TextBlockRedactor` и типы подключения. [useNoteOpening.ts](src/TextBlockEditor/integration/useNoteOpening.ts) связывает открытие, снимки, сохранение и показ картинок. [checkNoteVersion.ts](src/TextBlockEditor/integration/checkNoteVersion.ts) выбирает серверный снимок или черновик и подключает трансфер. |
| Файловый сервис | [integration/images](src/TextBlockEditor/integration/images/) хранит временные источники картинок и обычных файлов, управляет общей очередью и получает сохранённые картинки для показа. |
| Трансфер | [transfer/index.ts](src/TextBlockEditor/transfer/index.ts) экспортирует сессию сохранения, адаптеры и типы. [documentTransfer.ts](src/TextBlockEditor/transfer/documentTransfer.ts) управляет черновиком, таймером, доставкой и подтверждениями. |
| Демо | [App.tsx](src/App.tsx) подключает редактор к текстовым примерам из [exampleNotes.ts](src/demo/exampleNotes.ts), хранилищу в памяти и локальному клиенту. Показывает текущий JSON и последний подготовленный запрос. |

`main.tsx` монтирует React. Базовые стили лежат в [index.css](src/index.css), собственные классы компонентов — в соседних `*.module.css`. Совместимость с BlockNote обеспечивается форматом внешних блоков.

## Как проходят данные

1. `TextBlockRedactor` монтирует сессию по `noteId`. [Адаптер входа](src/TextBlockEditor/integration/blocksToNoteDocument.ts) нормализует серверные блоки. С подключённой доставкой интеграция выбирает локальный черновик для первого показа, если он доступен. Трансфер получает отдельный серверный снимок для сравнения.
2. `TextEditor` преобразует `NoteDocument` в Tiptap JSON. Внутренний документ содержит корневой `doc` и ID верхнеуровневых блоков в `attrs.id`. Абзацы содержат текст, `image` и `file` остаются атомарными узлами, а в `table` находятся узлы строк, ячеек и их текста.
3. После правки `TextEditor` преобразует документ обратно и сразу вызывает `onChange`. Оболочка передаёт снимок трансферу, очереди загрузки и вызывающему приложению.
4. Трансфер сразу записывает черновик. После 1000 мс паузы [diffBlocks.ts](src/TextBlockEditor/transfer/diffBlocks.ts) находит одиночную правку с прежним UUID, включая смену типа, или минимальный непрерывный диапазон изменений. [restDelivery.ts](src/TextBlockEditor/transfer/restDelivery.ts) готовит `PUT /blocks/{id}` или `POST /blocks/operations`.
5. Успешная доставка подтверждает отправленный снимок. [localDraftStore.ts](src/TextBlockEditor/transfer/localDraftStore.ts) очищает запись при совпадении `writeId`, поэтому более свежий черновик сохраняется. При неизвестном результате отправка ждёт сверки с актуальной серверной базой.

При смене `noteId` старая сессия закрывается. При том же `noteId` изменение входного массива сохраняет открытый документ. Смена `theme`, `background`, `fontFamily` или `editable` также сохраняет историю и текущие правки. Пустая заметка без черновика даёт исходный снимок `[]` и пустой абзац с UUID v7. Этот ID используется при первой отправке создания блока. Прозрачная область под последним блоком доступна в режиме редактирования и остаётся вне `NoteDocument`.

### Картинки и обычные файлы

- [useAttachmentInsertion.ts](src/TextBlockEditor/editor/attachments/useAttachmentInsertion.ts) выбирает HTML и файлы из буфера, обрабатывает сброс и отслеживает цель, пока готовятся файлы. [insertAttachments.ts](src/TextBlockEditor/editor/attachments/insertAttachments.ts) связывает создание блоков и подготовленные источники с общей транзакцией вставки.
- [sourceStore.ts](src/TextBlockEditor/integration/images/sourceStore.ts) хранит URL картинок и строковые записи файлов по заметке и блоку. Источники записываются до публикации партии. Используется переданный `storage` или `localStorage` при его отсутствии.
- [queue.ts](src/TextBlockEditor/integration/images/queue.ts) запускает загрузку после подтверждения пустого блока, держит до трёх активных попыток для картинок и обычных файлов и поддерживает повтор. Полученный `fileId` записывается в `props.url` командой редактора и проходит обычное сохранение.
- [display.ts](src/TextBlockEditor/integration/images/display.ts) получает содержимое сохранённых картинок и управляет временными адресами. [ImageView.tsx](src/TextBlockEditor/editor/image/ImageView.tsx) показывает ожидание, результат или ошибку. Статусы показа и загрузки живут вне `NoteDocument`.

### Таблицы

- [parseTablePaste.ts](src/TextBlockEditor/editor/table/parseTablePaste.ts) читает самостоятельную HTML-таблицу из буфера, извлекает текст и проверяет сетку после ограничения до 50 × 50. Если ячеек в сохраняемой части нет, применяется обычный маршрут вставки.
- [layout.ts](src/TextBlockEditor/editor/table/layout.ts) рассчитывает занимаемые позиции с учётом объединений. Импорт использует их при обрезке, модель — при проверке готового `tableContent`.
- [TableNode.ts](src/TextBlockEditor/editor/table/TableNode.ts) задаёт схему строк и ячеек. [block.ts](src/TextBlockEditor/editor/table/block.ts) преобразует эти узлы в один внешний блок с `tableContent` и обратно.
- [cellEditing.ts](src/TextBlockEditor/editor/table/cellEditing.ts) обрабатывает переносы и вставку текста в ячейку и защищает геометрию при правках. [pasteTable.ts](src/TextBlockEditor/editor/table/pasteTable.ts) выбирает обработку в ячейке или вставку таблицы целиком. [extensions.ts](src/TextBlockEditor/editor/extensions.ts) подключает общую историю для `Ctrl+Z`.

## Где искать проверки

| Что проверяется | Где |
| --- | --- |
| Преобразование документа, типы блоков, порядок, ID и пустые документы | [Тест модели](tests/editor/model/noteDocumentConverter.test.ts) и [тест идентичности](tests/editor/identity/paragraphIdentity.test.ts) |
| Enter/Backspace, вставка HTML и команда изменения ссылки картинки | [Тесты редактора](tests/editor/) |
| Форматированный буфер, Markdown, оформление, режим просмотра, боковые меню и продолжение ввода | [Тесты интеграции редактора](tests/integration/TextBlockRedactor.test.tsx) |
| Модель, геометрия, обрезка, редактирование и сохранение таблиц | [Модель и импорт таблицы](tests/editor/table/) и [интеграция таблиц](tests/integration/tableIntegration.test.tsx) |
| Открытие заметки, черновики, вложения, файловый сервис, вставка и загрузка файлов | [Интеграционные тесты](tests/integration/) |
| Сравнение снимков, черновик, таймер и REST-операции | [Тесты трансфера](tests/transfer/) |
| Переключение заметок, JSON и предпросмотр запроса | [Тест демо](tests/demo/App.test.tsx) |
| Переносимость исходников и публичного входа (TypeScript 6 и профиль приложения 5.9.3) | [Проверки границ и примеров подключения](tests/portability/) |

Набор файлов задан в [vitest.config.ts](vitest.config.ts). Сценарии с пометкой `jsdom` работают в DOM-эмуляции. Ручные сценарии приведены в [README](README.md#ручная-проверка-в-демо) и [инструкции подключения](docs/blocknote-view-integration.md#самостоятельная-проверка). Версии инструментов и команды перечислены в [package.json](package.json), параметры локального сервера — в [vite.config.ts](vite.config.ts).
