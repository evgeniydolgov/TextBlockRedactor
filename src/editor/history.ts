import { closeHistory } from '@tiptap/pm/history'
import type { Transaction } from '@tiptap/pm/state'

export const isolatedHistory = 'isolatedHistory'

export function isolateHistory(transaction: Transaction): Transaction {
  return closeHistory(transaction).setMeta(isolatedHistory, true)
}
