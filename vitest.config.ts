import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/editor/model/tests/noteDocumentConverter.test.ts',
      'src/editor/inlineText/colorPalette.test.ts',
      'src/editor/contentLimits/contentLimits.test.ts',
      'src/editor/identity/tests/paragraphIdentity.test.ts',
      'src/editor/tests/htmlPaste.test.ts',
      'src/editor/markdownPaste/tests/parser.test.ts',
      'src/editor/tests/imageCommand.test.ts',
      'src/editor/tests/moveBlock.test.ts',
      'src/editor/tests/paragraphKeyboard.test.ts',
      'src/editor/table/tests/*.test.ts',
      'src/integration/tests/editorDocument.test.ts',
      'src/integration/tests/TextBlockRedactor.test.tsx',
      'src/integration/tests/tableIntegration.test.tsx',
      'src/integration/tests/pastedImageUpload.test.tsx',
      'src/integration/tests/editorFileService.test.tsx',
      'src/integration/tests/blockDrag.test.tsx',
      'src/transfer/tests/*.test.ts',
      'src/demo/tests/*.test.tsx',
    ],
  },
})
