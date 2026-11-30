import type { CSSProperties } from 'react'

// Fill style for a percentage bar. `--p` lets a theme snap the fill to whole ticks (gundam).
export const meterFill = (p: number): CSSProperties => ({ width: `${p}%`, '--p': p } as CSSProperties)
