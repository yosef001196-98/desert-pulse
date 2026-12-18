import Dexie, { type Table } from 'dexie'

export interface SaveRow {
  id: string
  beacons: boolean[]
  choice1: string
  choice2: string
  ending: string
  endingId?: string
  extra?: string
  updatedAt: number
}

class DesertPulseDB extends Dexie {
  saves!: Table<SaveRow, string>
  constructor() {
    super('desert-pulse')
    this.version(1).stores({ saves: 'id' })
  }
}

export const db = new DesertPulseDB()

export async function loadSave(): Promise<SaveRow | undefined> {
  try { const r = await db.saves.get('slot1'); if (r) return r } catch {}
  try { const raw = localStorage.getItem('desert-pulse-save'); if (raw) return JSON.parse(raw) } catch {}
  return undefined
}
export async function writeSave(row: Omit<SaveRow, 'id' | 'updatedAt'>) {
  const full = { ...row, id: 'slot1', updatedAt: Date.now() }
  try { localStorage.setItem('desert-pulse-save', JSON.stringify(full)) } catch {}
  try { await db.saves.put(full) } catch { /* offline save best-effort */ }
}
export async function clearSave() {
  try { localStorage.removeItem('desert-pulse-save') } catch {}
  try { await db.saves.delete('slot1') } catch { /* ignore */ }
}
