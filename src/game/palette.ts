import { formatHex, oklch } from 'culori'
import { sandDark, amberDark } from '@radix-ui/colors'

// OKLCH desert palette generated with Culori, anchored on Radix scales.
export const palette = {
  sand: formatHex(oklch({ mode: 'oklch', l: 0.78, c: 0.09, h: 75 }))!,
  dune: formatHex(oklch({ mode: 'oklch', l: 0.62, c: 0.11, h: 62 }))!,
  ember: formatHex(oklch({ mode: 'oklch', l: 0.72, c: 0.16, h: 48 }))!,
  pulse: formatHex(oklch({ mode: 'oklch', l: 0.85, c: 0.15, h: 95 }))!,
  moon: formatHex(oklch({ mode: 'oklch', l: 0.82, c: 0.06, h: 240 }))!,
  ink: sandDark.sand1,
  panel: sandDark.sand3,
  border: sandDark.sand7,
  text: sandDark.sand12,
  muted: sandDark.sand11,
  accent: amberDark.amber9,
  accentText: amberDark.amber11,
}
