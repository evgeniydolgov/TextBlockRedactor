export type ParagraphBlock = {
  id: string
  type: 'paragraph'
  props: {
    textColor: 'default'
    backgroundColor: 'default'
    textAlignment: 'left'
  }
  content: { type: 'text'; text: string; styles: Record<string, never> }[]
  children: []
}

export type NoteDocument = ParagraphBlock[]

export function createParagraph(id: string, text = ''): ParagraphBlock {
  return {
    id,
    type: 'paragraph',
    props: {
      textColor: 'default',
      backgroundColor: 'default',
      textAlignment: 'left',
    },
    content: [{ type: 'text', text, styles: {} }],
    children: [],
  }
}
