import type { UseAction } from '../data/useAction'
import type { Confirm } from './Sheet'

export type Said = { text: string; f?: boolean }

// A confirm that closes its sheet at the click (item_377): `say` shows at once, the call runs
// behind under the pending id, a refusal replaces the line with its reason.
export function fastConfirm<T>(ua: Pick<UseAction<T>, 'run' | 'error'>, id: string, cf: Confirm, say: string, setSaid: (s: Said) => void): Confirm {
  return {
    ...cf,
    run: async (account) => {
      setSaid({ text: say })
      void ua.run(id, () => cf.run(account)).then((ok) => { if (!ok) setSaid({ text: ua.error(id), f: true }) })
    },
  }
}
