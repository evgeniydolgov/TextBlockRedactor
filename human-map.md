# Карта проекта

Карта показывает, где живут правила редактирования, открытие заметки, работа с файлами и сохранение. Действующее поведение описано в [OpenSpec](openspec/specs/), примеры подключения — в [инструкции интеграции](docs/blocknote-view-integration.md).

## Границы модулей

| Область | Точка входа и ответственность |
| --- | --- |
| Редактор | [editor/index.ts](src/editor/index.ts) экспортирует `TextEditor` и типы документа. [TextEditor.tsx](src/editor/TextEditor.tsx) монтирует Tiptap, подключает события ввода и публикует снимки после транзакций. [extensions.ts](src/editor/extensions.ts) определяет схему и расширения. |
| Модель | [noteDocument.ts](src/editor/model/noteDocument.ts) регистрирует допустимые типы блоков, проверяет общую форму, уникальность UUID v7 и пустой `children`. [Конвертер](src/editor/model/noteDocumentConverter.ts) переводит внешний массив в Tiptap JSON и обратно. |
| Абзац | [editor/paragraph](src/editor/paragraph/) владеет моделью абзаца, узлом и командами Enter/Backspace. [plainTextPaste.ts](src/editor/plainTextPaste.ts) обрабатывает обычную текстовую вставку. |
| Форматирование текста | [editor/inlineText](src/editor/inlineText/) владеет форматом фрагментов и командами редактора. [Палитра](src/editor/inlineText/colorPalette.ts) задаёт оттенки для marks и образцов, а [цветовые кнопки](src/editor/inlineText/InlineColorControls.tsx) управляют меню и фокусом. |
| Панель форматирования | [FormattingToolbar.tsx](src/editor/formattingToolbar/FormattingToolbar.tsx) подключает один компонент в шапке или у выделения. [items.ts](src/editor/formattingToolbar/items.ts) задаёт порядок и подписи кнопок внутри групп. [useFormattingCommands.ts](src/editor/useFormattingCommands.ts) связывает панель с командами редактора. |
| Ссылки | [editor/link](src/editor/link/) владеет проверкой адреса, созданием ссылки на выделении, правкой сохранённой строки, формой и открытием. [Inline-содержимое](src/editor/inlineText/content.ts) связывает ссылки и текстовые фрагменты в снимке блока. |
| Заголовок | [editor/heading](src/editor/heading/) владеет проверкой уровня, форматом блока, узлом и переходом в абзац по Enter. |
| Тип текстового блока | [textBlockType.ts](src/editor/blockType/textBlockType.ts) вычисляет подходящие блоки по выделению и применяет преобразование одной транзакцией. [TextBlockTypeSelector.tsx](src/editor/blockType/TextBlockTypeSelector.tsx) показывает состояние на общей панели форматирования. |
| Буфер обмена | [clipboard](src/editor/clipboard/) владеет собственным форматом копирования и порядком форматированной вставки. [htmlPaste](src/editor/htmlPaste/) и [markdownPaste](src/editor/markdownPaste/) преобразуют внешнюю разметку в узлы редактора. |
| Оформление и режим просмотра | [appearance.ts](src/editor/appearance.ts) определяет тему экземпляра, [appearance.module.css](src/editor/appearance.module.css) задаёт палитры, [TextEditor.module.css](src/editor/TextEditor.module.css) задаёт раскладку полотна. [editability.ts](src/editor/editability.ts) предоставляет состояние редактирования представлениям блоков. |
| Боковые меню | [BlockHandles.tsx](src/editor/blockHandles/BlockHandles.tsx) выбирает цель по наведению и держит открытым одно меню. [BlockMenu.tsx](src/editor/blockHandles/BlockMenu.tsx) отвечает за позиционирование, фокус и навигацию в обоих меню. |
| Меню вставки блока | [BlockInsertMenu.tsx](src/editor/blockInsertMenu/BlockInsertMenu.tsx) показывает свой список и передаёт тип и цель команде [insertBlock.ts](src/editor/blockType/insertBlock.ts). Команда владеет правилами создания блока, выбора позиции и UUID. |
| Меню действий блока | [BlockActionsMenu.tsx](src/editor/blockActionsMenu/BlockActionsMenu.tsx) хранит русские пункты и палитру фона. [Команды блока](src/editor/blockActions/commands.ts) находят цель по UUID, удаляют блок или меняют его фон. |
| Продолжение ввода | [TrailingRow.tsx](src/editor/trailingRow/TrailingRow.tsx) занимает свободную область полотна ниже блоков. Команда `continueDocument` передаёт последний блок в действующую команду вставки. Та фокусирует пустой абзац или создаёт новый. |
| Изображение | [editor/image](src/editor/image/) владеет моделью, узлом и представлением картинки и разбирает изображения во вставленном HTML. |
| Вложение | [editor/file](src/editor/file/) владеет формой блока `file` и его представлением, включая состояния загрузки. |
| Вставка файлов | [editor/attachments](src/editor/attachments/) определяет цель вставки из буфера или при сбросе и передаёт подготовленные источники в общую операцию вставки. |
| Таблица | [editor/table/index.ts](src/editor/table/index.ts) экспортирует модель блока, расширения и обработчик вставки. Модуль преобразует `tableContent`, проверяет геометрию, разбирает HTML, ограничивает размер и редактирует текст ячеек. [insertBlockFragment.ts](src/editor/insertBlockFragment.ts) вставляет таблицы и вложения по общим правилам верхнеуровневых блоков. |
| Идентичность | [blockIdentity.ts](src/editor/identity/blockIdentity.ts) определяет правила UUID v7. [BlockIdentityExtension.ts](src/editor/identity/BlockIdentityExtension.ts) нормализует ID после правок. При разделении ID сохраняется у первого абзаца, при объединении — у предыдущего. |
| Открытие заметки | [integration/index.ts](src/integration/index.ts) экспортирует `TextBlockRedactor` и типы подключения. [useNoteOpening.ts](src/integration/useNoteOpening.ts) связывает открытие, снимки, сохранение и показ картинок. [checkNoteVersion.ts](src/integration/checkNoteVersion.ts) выбирает серверный снимок или черновик и подключает трансфер. |
| Файловый сервис | [integration/images](src/integration/images/) хранит временные источники картинок и обычных файлов, управляет общей очередью и получает сохранённые картинки для показа. |
| Трансфер | [transfer/index.ts](src/transfer/index.ts) экспортирует сессию сохранения, адаптеры и типы. [documentTransfer.ts](src/transfer/documentTransfer.ts) управляет черновиком, таймером, доставкой и подтверждениями. |
| Демо | [App.tsx](src/App.tsx) подключает редактор к текстовым примерам из [exampleNotes.ts](src/exampleNotes.ts), хранилищу в памяти и локальному клиенту. Показывает текущий JSON и последний подготовленный запрос. |

`main.tsx` монтирует React. Базовые стили лежат в [index.css](src/index.css), собственные классы компонентов — в соседних `*.module.css`. Совместимость с BlockNote обеспечивается форматом внешних блоков.

## Как проходят данные

1. `TextBlockRedactor` монтирует сессию по `noteId`. [Адаптер входа](src/integration/blocksToNoteDocument.ts) нормализует серверные блоки. С подключённой доставкой интеграция выбирает локальный черновик для первого показа, если он доступен. Трансфер получает отдельный серверный снимок для сравнения.
2. `TextEditor` преобразует `NoteDocument` в Tiptap JSON. Внутренний документ содержит корневой `doc` и ID верхнеуровневых блоков в `attrs.id`. Абзацы содержат текст, `image` и `file` остаются атомарными узлами, а в `table` находятся узлы строк, ячеек и их текста.
3. После правки `TextEditor` преобразует документ обратно и сразу вызывает `onChange`. Оболочка передаёт снимок трансферу, очереди загрузки и вызывающему приложению.
4. Трансфер сразу записывает черновик. После 1000 мс паузы [diffBlocks.ts](src/transfer/diffBlocks.ts) находит одиночную правку с прежним UUID, включая смену типа, или минимальный непрерывный диапазон изменений. [restDelivery.ts](src/transfer/restDelivery.ts) готовит `PUT /blocks/{id}` или `POST /blocks/operations`.
5. Успешная доставка подтверждает отправленный снимок. [localDraftStore.ts](src/transfer/localDraftStore.ts) очищает запись при совпадении `writeId`, поэтому более свежий черновик сохраняется. При неизвестном результате отправка ждёт сверки с актуальной серверной базой.

При смене `noteId` старая сессия закрывается. При том же `noteId` изменение входного массива сохраняет открытый документ. Смена `theme`, `background`, `fontFamily` или `editable` также сохраняет историю и текущие правки. Пустая заметка без черновика даёт исходный снимок `[]` и пустой абзац с UUID v7. Этот ID используется при первой отправке создания блока. Прозрачная область под последним блоком доступна в режиме редактирования и остаётся вне `NoteDocument`.

### Картинки и обычные файлы

- [useAttachmentInsertion.ts](src/editor/attachments/useAttachmentInsertion.ts) выбирает HTML и файлы из буфера, обрабатывает сброс и отслеживает цель, пока готовятся файлы. [insertAttachments.ts](src/editor/attachments/insertAttachments.ts) связывает создание блоков и подготовленные источники с общей транзакцией вставки.
- [sourceStore.ts](src/integration/images/sourceStore.ts) хранит URL картинок и строковые записи файлов по заметке и блоку. Источники записываются до публикации партии. Используется переданный `imageSourceStorage` или `localStorage` при его отсутствии.
- [queue.ts](src/integration/images/queue.ts) запускает загрузку после подтверждения пустого блока, держит до трёх активных попыток для картинок и обычных файлов и поддерживает повтор. Полученный `fileId` записывается в `props.url` командой редактора и проходит обычное сохранение.
- [display.ts](src/integration/images/display.ts) получает содержимое сохранённых картинок и управляет временными адресами. [ImageView.tsx](src/editor/image/ImageView.tsx) показывает ожидание, результат или ошибку. Статусы показа и загрузки живут вне `NoteDocument`.

### Таблицы

- [parseTablePaste.ts](src/editor/table/parseTablePaste.ts) читает самостоятельную HTML-таблицу из буфера, извлекает текст и проверяет сетку после ограничения до 50 × 50. Если ячеек в сохраняемой части нет, применяется обычный маршрут вставки.
- [layout.ts](src/editor/table/layout.ts) рассчитывает занимаемые позиции с учётом объединений. Импорт использует их при обрезке, модель — при проверке готового `tableContent`.
- [TableNode.ts](src/editor/table/TableNode.ts) задаёт схему строк и ячеек. [block.ts](src/editor/table/block.ts) преобразует эти узлы в один внешний блок с `tableContent` и обратно.
- [cellEditing.ts](src/editor/table/cellEditing.ts) обрабатывает переносы и вставку текста в ячейку и защищает геометрию при правках. [pasteTable.ts](src/editor/table/pasteTable.ts) выбирает обработку в ячейке или вставку таблицы целиком. [extensions.ts](src/editor/extensions.ts) подключает общую историю для `Ctrl+Z`.

## Где искать проверки

| Что проверяется | Где |
| --- | --- |
| Преобразование документа, типы блоков, порядок, ID и пустые документы | [Тест модели](src/editor/model/tests/noteDocumentConverter.test.ts) и [тест идентичности](src/editor/identity/tests/paragraphIdentity.test.ts) |
| Enter/Backspace, вставка HTML и команда изменения ссылки картинки | [Тесты редактора](src/editor/tests/) |
| Форматированный буфер, Markdown, оформление, режим просмотра, боковые меню и продолжение ввода | [Тесты интеграции редактора](src/integration/tests/TextBlockRedactor.test.tsx) |
| Модель, геометрия, обрезка, редактирование и сохранение таблиц | [Модель и импорт таблицы](src/editor/table/tests/) и [интеграция таблиц](src/integration/tests/tableIntegration.test.tsx) |
| Открытие заметки, черновики, вложения, файловый сервис, вставка и загрузка файлов | [Интеграционные тесты](src/integration/tests/) |
| Сравнение снимков, черновик, таймер и REST-операции | [Тесты трансфера](src/transfer/tests/) |
| Переключение заметок, JSON и предпросмотр запроса | [Тест демо](src/demo/tests/App.test.tsx) |

Набор файлов задан в [vitest.config.ts](vitest.config.ts). Сценарии с пометкой `jsdom` работают в DOM-эмуляции. Ручные сценарии приведены в [README](README.md#ручная-проверка-в-демо) и [инструкции подключения](docs/blocknote-view-integration.md#самостоятельная-проверка). Версии инструментов и команды перечислены в [package.json](package.json), параметры локального сервера — в [vite.config.ts](vite.config.ts).
