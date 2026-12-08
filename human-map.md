# Карта проекта

Карта показывает, где живут правила редактирования, открытие заметки, работа с файлами и сохранение. Действующее поведение описано в [OpenSpec](openspec/specs/), примеры подключения — в [инструкции интеграции](docs/blocknote-view-integration.md).

## Границы модулей

| Область | Точка входа и ответственность |
| --- | --- |
| Редактор | [editor/index.ts](src/editor/index.ts) экспортирует `TextEditor` и типы документа. [TextEditor.tsx](src/editor/TextEditor.tsx) монтирует Tiptap, подключает события ввода и публикует снимки после транзакций. [extensions.ts](src/editor/extensions.ts) определяет схему и расширения. |
| Модель | [noteDocument.ts](src/editor/model/noteDocument.ts) регистрирует `paragraph`, `image` и `file`, проверяет общую форму, уникальность UUID v7 и пустой `children`. [Конвертер](src/editor/model/noteDocumentConverter.ts) переводит внешний массив в Tiptap JSON и обратно. |
| Абзац | [editor/paragraph](src/editor/paragraph/) владеет формой текста, узлом и командами Enter/Backspace. [plainTextPaste.ts](src/editor/plainTextPaste.ts) обрабатывает обычную текстовую вставку. |
| Изображение | [editor/image](src/editor/image/) владеет моделью, узлом и представлением картинки, определяет цель вставки и применяет транзакцию. Подготовку источников и показ сохранённых файлов редактор запрашивает через переданные операции. |
| Вложение | [editor/file](src/editor/file/) владеет формой готового блока `file` и его представлением. Строка вложения показывает данные из снимка заметки. |
| Идентичность | [blockIdentity.ts](src/editor/identity/blockIdentity.ts) определяет правила UUID v7. [BlockIdentityExtension.ts](src/editor/identity/BlockIdentityExtension.ts) нормализует ID после правок. При разделении ID сохраняется у первого абзаца, при объединении — у предыдущего. |
| Открытие заметки | [integration/index.ts](src/integration/index.ts) экспортирует `TextBlockRedactor` и типы подключения. [useNoteOpening.ts](src/integration/useNoteOpening.ts) связывает открытие, снимки, сохранение и показ картинок. [checkNoteVersion.ts](src/integration/checkNoteVersion.ts) выбирает серверный снимок или черновик и подключает трансфер. |
| Файловый сервис | [integration/images](src/integration/images/) хранит временные источники картинок, управляет очередью загрузки, получением сохранённых файлов и временными адресами для показа. |
| Трансфер | [transfer/index.ts](src/transfer/index.ts) экспортирует сессию сохранения, адаптеры и типы. [documentTransfer.ts](src/transfer/documentTransfer.ts) управляет черновиком, таймером, доставкой и подтверждениями. |
| Демо | [App.tsx](src/App.tsx) подключает редактор к текстовым примерам из [exampleNotes.ts](src/exampleNotes.ts), хранилищу в памяти и локальному клиенту. Показывает текущий JSON и последний подготовленный запрос. |

`main.tsx` монтирует React. Базовые стили лежат в [index.css](src/index.css), собственные классы компонентов — в соседних `*.module.css`. Совместимость с BlockNote обеспечивается форматом внешних блоков.

## Как проходят данные

1. `TextBlockRedactor` монтирует сессию по `noteId`. [Адаптер входа](src/integration/blocksToNoteDocument.ts) нормализует серверные блоки. С подключённой доставкой интеграция выбирает локальный черновик для первого показа, если он доступен. Трансфер получает отдельный серверный снимок для сравнения.
2. `TextEditor` преобразует `NoteDocument` в Tiptap JSON. Внутренний документ содержит корневой `doc`, ID верхнеуровневых блоков в `attrs.id`, текстовые узлы внутри абзацев и атомарные узлы для `image` и `file`.
3. После правки `TextEditor` преобразует документ обратно и сразу вызывает `onChange`. Оболочка передаёт снимок трансферу, очереди картинок и вызывающему приложению.
4. Трансфер сразу записывает черновик. После 1000 мс паузы [diffBlocks.ts](src/transfer/diffBlocks.ts) находит одиночную правку или минимальный непрерывный диапазон изменений. [restDelivery.ts](src/transfer/restDelivery.ts) готовит `PUT /blocks/{id}` или `POST /blocks/operations`.
5. Успешная доставка подтверждает отправленный снимок. [localDraftStore.ts](src/transfer/localDraftStore.ts) очищает запись при совпадении `writeId`, поэтому более свежий черновик сохраняется. При неизвестном результате отправка ждёт сверки с актуальной серверной базой.

При смене `noteId` старая сессия закрывается. При том же `noteId` изменение входного массива сохраняет открытый документ. Пустая заметка без черновика даёт исходный снимок `[]` и редактируемый пустой абзац с UUID v7. Этот ID используется при первой отправке создания блока.

### Картинки

- [useImageInsertion.ts](src/editor/image/useImageInsertion.ts) выбирает HTML или файлы из буфера, обрабатывает сброс и отслеживает исходную цель, пока готовятся файлы. [insertImages.ts](src/editor/image/insertImages.ts) рассчитывает разрез абзаца, назначает ID и вставляет блоки одной транзакцией.
- [sourceStore.ts](src/integration/images/sourceStore.ts) хранит URL и файлы картинок по заметке и блоку. Файлы записываются до публикации блоков. По умолчанию используется `localStorage`, приложение может передать `imageSourceStorage`.
- [queue.ts](src/integration/images/queue.ts) запускает загрузку после подтверждения пустого блока, держит до трёх активных попыток и поддерживает повтор для отдельной картинки. Полученный `fileId` записывается в `props.url` командой редактора и проходит обычное сохранение.
- [display.ts](src/integration/images/display.ts) получает содержимое сохранённых картинок и управляет временными адресами. [ImageView.tsx](src/editor/image/ImageView.tsx) показывает ожидание, результат или ошибку. Статусы показа и загрузки живут вне `NoteDocument`.

## Где искать проверки

| Что проверяется | Где |
| --- | --- |
| Преобразование документа, типы блоков, порядок, ID и пустые документы | [Тест модели](src/editor/model/tests/noteDocumentConverter.test.ts) и [тест идентичности](src/editor/identity/tests/paragraphIdentity.test.ts) |
| Enter/Backspace, вставка HTML и команда изменения ссылки картинки | [Тесты редактора](src/editor/tests/) |
| Открытие заметки, черновики, вложения, файловый сервис, вставка и загрузка картинок | [Интеграционные тесты](src/integration/tests/) |
| Сравнение снимков, черновик, таймер и REST-операции | [Тесты трансфера](src/transfer/tests/) |
| Переключение заметок, JSON и предпросмотр запроса | [Тест демо](src/demo/tests/App.test.tsx) |

Набор файлов задан в [vitest.config.ts](vitest.config.ts). Сценарии с пометкой `jsdom` работают в DOM-эмуляции. Ручные сценарии приведены в [README](README.md#ручная-проверка-в-демо) и [инструкции подключения](docs/blocknote-view-integration.md#самостоятельная-проверка). Версии инструментов и команды перечислены в [package.json](package.json), параметры локального сервера — в [vite.config.ts](vite.config.ts).
