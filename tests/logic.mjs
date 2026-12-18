import { Story } from 'inkjs'
import { readFileSync } from 'node:fs'
const json = JSON.parse(readFileSync(new URL('../src/story/obelisk.json', import.meta.url)))

function drain(s) {
  const lines = []
  while (s.canContinue) { const l = s.Continue()?.trim(); if (l) lines.push(l) }
  return lines
}

// Beacon memory knots exist and speak
for (const knot of ['beacon_1', 'beacon_2', 'beacon_3']) {
  const s = new Story(json)
  s.ChoosePathString(knot)
  const lines = drain(s)
  if (!lines.length) throw new Error(`${knot} has no memory lines`)
  console.log(knot.toUpperCase() + ':', lines[0].slice(0, 60) + '…')
}

// Walk every Q1 x Q2 combo; exactly 3 distinct endings must result
const endings = new Map()
for (const q1 of [0, 1]) {
  for (const q2 of [0, 1, 2]) {
    const s = new Story(json)
    s.variablesState['beacons'] = 3
    s.ChoosePathString('obelisk')
    drain(s)
    if (s.currentChoices.length !== 2) throw new Error('Q1 must offer 2 choices')
    s.ChooseChoiceIndex(q1)
    drain(s)
    if (s.currentChoices.length !== 3) throw new Error('Q2 must offer 3 choices')
    s.ChooseChoiceIndex(q2)
    const lines = drain(s)
    const id = s.variablesState['ending_id']
    const c1 = s.variablesState['choice1']
    const c2 = s.variablesState['choice2']
    if (!id || !lines.length) throw new Error(`no ending for q1=${q1} q2=${q2}`)
    if (c2 !== id) throw new Error(`choice2/ending mismatch: ${c2} vs ${id}`)
    endings.set(id, (endings.get(id) ?? 0) + 1)
    console.log(`Q1=${c1} Q2=${c2} -> ENDING ${id}:`, lines[lines.length - 1].slice(0, 70) + '…')
  }
}
const expected = ['release', 'guard', 'erase']
if (endings.size !== 3 || !expected.every((e) => endings.get(e) === 2)) {
  throw new Error('expected exactly 3 endings x2 paths, got ' + JSON.stringify([...endings]))
}
console.log('INK LOGIC PASS — 3 beacons, 2 questions, exactly 3 endings')
