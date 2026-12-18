import { formatHex, oklch } from 'culori'
import { grassDark, greenDark } from '@radix-ui/colors'

// OKLCH green-valley palette generated with Culori, anchored on Radix scales.
export const palette = {
  sand: formatHex(oklch({ mode: 'oklch', l: 0.78, c: 0.12, h: 140 }))!,
  dune: formatHex(oklch({ mode: 'oklch', l: 0.62, c: 0.13, h: 145 }))!,
  ember: formatHex(oklch({ mode: 'oklch', l: 0.72, c: 0.16, h: 55 }))!,
  pulse: formatHex(oklch({ mode: 'oklch', l: 0.85, c: 0.16, h: 135 }))!,
  moon: formatHex(oklch({ mode: 'oklch', l: 0.82, c: 0.07, h: 230 }))!,
  ink: grassDark.grass1,
  panel: grassDark.grass3,
  border: grassDark.grass7,
  text: grassDark.grass12,
  muted: grassDark.grass11,
  accent: greenDark.green9,
  accentText: greenDark.green11,
}
