import * as Tone from 'tone'
// @ts-ignore - jsfxr ships no types
import { sfxr } from 'jsfxr'

let synth: Tone.PolySynth | null = null
let muted = false
export function setMuted(m: boolean) { muted = m }

async function ensure() {
  if (muted) return null
  await Tone.start()
  if (!synth) synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' } }).toDestination()
  synth.volume.value = -14
  return synth
}

export async function toneChime(notes: string[]) {
  try {
    const s = await ensure(); if (!s) return
    const now = Tone.now()
    notes.forEach((n, i) => s.triggerAttackRelease(n, '8n', now + i * 0.12))
  } catch { /* audio is best-effort */ }
}

export function jsfxrCoin() {
  if (muted) return
  try {
    const sound = sfxr.generate('coin')
    const wave = sfxr.toWave(sound)
    const uri: string | undefined = wave?.dataURI ?? wave?.dataUri
    if (uri) { const a = new Audio(uri); a.volume = 0.35; void a.play() }
    else void toneChime(['E6', 'B6'])
  } catch { void toneChime(['E6', 'B6']) }
}
