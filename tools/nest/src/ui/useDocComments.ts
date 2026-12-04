// Comments on the docs of one row (item_351), kept like any draft: a tab change or a reload
// keeps them until the answer is sent.
import type { DocComment } from '../data/docComments'
import { useDraft } from './draft'

const parse = (raw: string): DocComment[] => {
  try { const v: unknown = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v as DocComment[] : [] } catch { return [] }
}
const hhmm = () => new Date().toTimeString().slice(0, 5)

export function useDocComments(key: string | undefined) {
  const [raw, setRaw] = useDraft(`doccm.${key ?? ''}`)
  const list = key ? parse(raw) : []
  const save = (cs: DocComment[]) => setRaw(cs.length ? JSON.stringify(cs) : '')
  return {
    list,
    add: (c: Omit<DocComment, 'id' | 'at'>) => {
      if (!c.text.trim()) return
      save([...list, { ...c, text: c.text.trim(), id: Math.max(0, ...list.map((x) => x.id)) + 1, at: hhmm() }])
    },
    edit: (id: number, text: string) => { if (text.trim()) save(list.map((x) => (x.id === id ? { ...x, text: text.trim() } : x))) },
    remove: (id: number) => save(list.filter((x) => x.id !== id)),
    reset: () => save([]),
  }
}
export type DocComments = ReturnType<typeof useDocComments>
