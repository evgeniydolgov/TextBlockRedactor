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

Текущее состояние: стартовый шаблон React. Цель первой реализации — редактор
на Tiptap/ProseMirror с обычным текстом без форматирования и отдельным контрактом
данных для существующего приложения. Бэкенд здесь не подключается.
Формат контракта и сценарии его работы нужно зафиксировать в первом change
до реализации. Старые спецификации и задачи не перенесены.

Артефакты хранятся в [openspec/](openspec/), навыки Codex — в `.agents/skills/`.
Список изменений: `npm.cmd run spec -- list`.
Проверяйте только затронутую область; полный quality gate и браузерные проверки
требуют отдельной явной команды пользователя. Коммиты пользователь делает вручную.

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
