import { create } from 'zustand'
import { Story } from 'inkjs'
import storyJson from '../story/obelisk.json'
import { clearSave, loadSave, writeSave } from './db'
import { jsfxrCoin, setMuted, toneChime } from './audio'
import { beaconMemory, companionIdle, companionLine } from '../i18n'
import { OUTFITS, QUESTS, WEAPONS } from './data'

export const BEACON_POS: [number, number, number][] = [
  [-36, 0, -2],
  [38, 0, -14],
  [0, 0, -34],
]

export type EndingId = 'release' | 'guard' | 'erase'

export interface DialogueState {
  lines: string[]
  choices: { index: number; text: string }[]
  /** Companion «طنين» comment — fully offline, authored lines only.
   *  Ink choices/endings stay authoritative; no external AI/API is called. */
  whisper: string
}

export interface MemoryState {
  beacon: number
  name: string
  voice: string
  echo: string
}

interface GameState {
  ready: boolean
  recastStatus: string
  beacons: boolean[]
  nearBeacon: number
  nearObelisk: boolean
  dialogue: DialogueState | null
  memory: MemoryState | null
  companion: string
  ending: string
  endingId: EndingId | ''
  choice1: string
  choice2: string
  muted: boolean
  toast: string
  langTick: number
  coins: number; gems: number; health: number; maxHealth: number; ammo: number
  potions: number; food: number; weapon: string; ownedWeapons: string[]
  outfit: string; ownedOutfits: string[]; kills: number; chestsOpened: number[]
  questsClaimed: string[]; nearShop: boolean; nearNpc: string; nearChest: number
  shopOpen: boolean; npcTalk: string; dead: boolean; playerPos: [number, number]
  zone: string; hitMark: number
  setReady: (r: boolean) => void
  setRecast: (s: string) => void
  setNear: (beacon: number, obelisk: boolean) => void
  activateBeacon: (i: number) => void
  closeMemory: () => void
  sayCompanion: (line: string) => void
  idleCompanion: () => void
  openObelisk: () => void
  choose: (index: number) => void
  closeDialogue: () => void
  toggleMute: () => void
  bumpLang: () => void
  reset: () => Promise<void>
  hydrate: () => Promise<void>
  setNear2: (shop: boolean, npc: string, chest: number) => void
  setPlayerPos: (x: number, z: number, zone: string) => void
  addLoot: (coins: number, gems: number, ammo?: number, msg?: string) => void
  buy: (kind: 'weapon' | 'outfit' | 'potion' | 'food' | 'ammo', id?: string) => void
  equip: (kind: 'weapon' | 'outfit', id: string) => void
  usePotion: () => void
  spendAmmo: () => boolean
  hurt: (dmg: number) => void
  killEnemy: (kind: string) => void
  openChest: (i: number) => void
  toggleShop: (open?: boolean) => void
  talkNpc: (id: string) => void
  respawn: () => void
}

let story: InstanceType<typeof Story> | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined

function showToast(set: any, toast: string, ms = 3200) {
  set({ toast })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => set({ toast: '' }), ms)
}

function persist(s: GameState) {
  void writeSave({
    beacons: s.beacons, choice1: s.choice1, choice2: s.choice2,
    ending: s.ending, endingId: s.endingId,
    extra: JSON.stringify({ coins:s.coins,gems:s.gems,health:s.health,ammo:s.ammo,potions:s.potions,food:s.food,weapon:s.weapon,ownedWeapons:s.ownedWeapons,outfit:s.outfit,ownedOutfits:s.ownedOutfits,kills:s.kills,chestsOpened:s.chestsOpened,questsClaimed:s.questsClaimed }),
  })
}
function checkQuests(set:any,get:any){
  const s=get(); let coins=s.coins,gems=s.gems; const claimed=[...s.questsClaimed]; const msgs:string[]=[]
  const metric={kills:s.kills,beacons:s.beacons.filter(Boolean).length,chests:s.chestsOpened.length}
  for(const q of QUESTS){ if(!claimed.includes(q.id)&&metric[q.metric]>=q.goal){claimed.push(q.id);coins+=q.reward;gems+=q.gems;msgs.push(`🏆 مهمة كاملة! +${q.reward} 🪙 +${q.gems} 💎`)} }
  if(msgs.length){ set({coins,gems,questsClaimed:claimed}); showToast(set,msgs.join(' '),4200); jsfxrCoin() }
}

function drainStory(whisper = ''): DialogueState {
  const lines: string[] = []
  if (!story) return { lines, choices: [], whisper }
  while (story.canContinue) {
    const line = story.Continue()?.trim()
    if (line) lines.push(line)
  }
  return {
    lines,
    choices: story.currentChoices.map((c: any) => ({ index: c.index, text: c.text })),
    whisper,
  }
}

export const useGame = create<GameState>((set, get) => ({
  ready: false,
  recastStatus: 'loading…',
  beacons: [false, false, false],
  nearBeacon: -1,
  nearObelisk: false,
  dialogue: null,
  memory: null,
  companion: '',
  ending: '',
  endingId: '',
  choice1: '',
  choice2: '',
  muted: false,
  toast: '',
  langTick: 0,
  coins: 60, gems: 0, health: 100, maxHealth: 100, ammo: 36, potions: 1, food: 1,
  weapon: 'revolver', ownedWeapons: ['revolver'], outfit: 'explorer', ownedOutfits: ['explorer'],
  kills: 0, chestsOpened: [], questsClaimed: [], nearShop: false, nearNpc: '', nearChest: -1,
  shopOpen: false, npcTalk: '', dead: false, playerPos: [0, 34], zone: 'القرية الخضراء', hitMark: 0,
  setReady: (ready) => set({ ready }),
  setRecast: (recastStatus) => set({ recastStatus }),
  setNear: (nearBeacon, nearObelisk) => {
    const s = get()
    if (s.nearBeacon !== nearBeacon || s.nearObelisk !== nearObelisk) set({ nearBeacon, nearObelisk })
  },
  activateBeacon: (i) => {
    const s = get()
    if (i < 0 || s.beacons[i]) return
    const beacons = [...s.beacons]; beacons[i] = true
    const count = beacons.filter(Boolean).length
    const mem = beaconMemory(i)
    set({
      beacons,
      memory: { beacon: i, ...mem },
      companion: companionLine(`beacon.${i}`),
    })
    showToast(set, count === 3 ? companionLine('allLit') : `${mem.name} اشتغلت (${count}/3) 📡`)
    set({ coins: get().coins + 50, gems: get().gems + 2 })
    jsfxrCoin(); checkQuests(set,get); persist(get())
  },
  closeMemory: () => set({ memory: null }),
  sayCompanion: (companion) => set({ companion }),
  idleCompanion: () => {
    const s = get()
    if (s.dialogue || s.memory || s.ending) return
    set({ companion: companionIdle() })
  },
  openObelisk: () => {
    const s = get()
    if (s.dialogue || s.ending || s.memory) return
    if (!s.beacons.every(Boolean)) {
      set({ companion: companionLine('obeliskSleeping') })
      showToast(set, companionLine('obeliskSleeping'), 2800)
      return
    }
    story = new Story(storyJson as any)
    story.variablesState['beacons'] = 3
    story.ChoosePathString('obelisk')
    set({ dialogue: drainStory(companionIdle(0.1)) })
    void toneChime(['A4', 'E5'])
  },
  choose: (index) => {
    if (!story) return
    story.ChooseChoiceIndex(index)
    const choice1 = String(story.variablesState['choice1'] ?? get().choice1)
    const choice2 = String(story.variablesState['choice2'] ?? get().choice2)
    const endingId = String(story.variablesState['ending_id'] ?? '') as EndingId | ''
    const dialogue = drainStory(
      endingId
        ? companionLine(`ending.${endingId}`)
        : choice1 === 'sun'
          ? companionLine('choiceSun')
          : companionLine('choiceMoon'),
    )
    if (dialogue.choices.length === 0) {
      const ending = dialogue.lines.join(' ')
      set({
        dialogue: null,
        ending,
        endingId,
        choice1,
        choice2,
        companion: companionLine(`ending.${endingId}`),
      })
      void toneChime(['C5', 'E5', 'G5', 'C6'])
    } else {
      set({ dialogue, choice1, choice2, companion: dialogue.whisper })
      void toneChime(['E5', 'A5'])
    }
    persist(get())
  },
  closeDialogue: () => set({ dialogue: null }),
  toggleMute: () => {
    const muted = !get().muted
    setMuted(muted)
    set({ muted })
  },
  bumpLang: () => set({ langTick: get().langTick + 1, companion: companionIdle(0) }),
  reset: async () => {
    await clearSave()
    story = null
    set({
      beacons: [false, false, false],
      dialogue: null,
      memory: null,
      ending: '',
      endingId: '',
      choice1: '',
      choice2: '',
      companion: companionLine('reset'), coins:60,gems:0,health:100,ammo:36,potions:1,food:1,weapon:'revolver',ownedWeapons:['revolver'],outfit:'explorer',ownedOutfits:['explorer'],kills:0,chestsOpened:[],questsClaimed:[],dead:false,shopOpen:false,npcTalk:'',
    })
    showToast(set, companionLine('reset'), 2500)
  },
  hydrate: async () => {
    const save = await loadSave()
    if (save) {
      set({
        beacons: save.beacons,
        choice1: save.choice1,
        choice2: save.choice2,
        ending: save.ending,
        endingId: (save.endingId as EndingId) || ((save.choice2 as EndingId) ?? ''),
        ...(save.extra ? JSON.parse(save.extra) : {}),
      })
    }
  },
  setNear2: (nearShop, nearNpc, nearChest) => { const s=get(); if(s.nearShop!==nearShop||s.nearNpc!==nearNpc||s.nearChest!==nearChest) set({nearShop,nearNpc,nearChest}) },
  setPlayerPos: (x,z,zone) => set({playerPos:[x,z],zone}),
  addLoot: (coins,gems,ammo=0,msg) => { set({coins:get().coins+coins,gems:get().gems+gems,ammo:get().ammo+ammo}); if(msg) showToast(set,msg); jsfxrCoin(); persist(get()) },
  buy: (kind,id) => { const s=get()
    if(kind==='weapon'||kind==='outfit'){ const item=(kind==='weapon'?WEAPONS:OUTFITS).find(x=>x.id===id); if(!item) return
      const owned=kind==='weapon'?s.ownedWeapons:s.ownedOutfits
      if(owned.includes(item.id)){ get().equip(kind,item.id); return }
      if(s.coins<item.price){ showToast(set,'🪙 الذهب مش كفاية! استكشف واقتل وحوش وافتح صناديق'); return }
      set(kind==='weapon'?{coins:s.coins-item.price,ownedWeapons:[...owned,item.id],weapon:item.id}:{coins:s.coins-item.price,ownedOutfits:[...owned,item.id],outfit:item.id})
      showToast(set,`✅ اشتريت ${item.name}!`); jsfxrCoin(); persist(get()); return }
    const price=kind==='potion'?30:kind==='food'?15:20
    if(s.coins<price){ showToast(set,'🪙 الذهب مش كفاية!'); return }
    set({coins:s.coins-price,potions:s.potions+(kind==='potion'?1:0),food:s.food+(kind==='food'?1:0),ammo:s.ammo+(kind==='ammo'?24:0)})
    showToast(set,'✅ تم الشراء!'); jsfxrCoin(); persist(get()) },
  equip: (kind,id) => { set(kind==='weapon'?{weapon:id}:{outfit:id}); persist(get()) },
  usePotion: () => { const s=get(); if(s.potions>0&&s.health<s.maxHealth){ set({potions:s.potions-1,health:Math.min(s.maxHealth,s.health+55)}); showToast(set,'🧪 صحتك رجعت!'); persist(get()) }
    else if(s.food>0&&s.health<s.maxHealth){ set({food:s.food-1,health:Math.min(s.maxHealth,s.health+25)}); showToast(set,'🍖 أكلت ورجعت طاقتك'); persist(get()) } },
  spendAmmo: () => { const s=get(); if(s.ammo<=0){ showToast(set,'🔫 الذخيرة خلصت! اشتري من ليلى في القرية'); return false } set({ammo:s.ammo-1}); return true },
  hurt: (dmg) => { const s=get(); if(s.dead) return; const health=Math.max(0,s.health-dmg); set({health,dead:health<=0,hitMark:Date.now()}); if(health<=0) showToast(set,'💀 وقعت على العشب… طنين هيصحيك في القرية',4000); persist(get()) },
  killEnemy: (kind) => { const loot:Record<string,[number,number,number]>={scorpion:[18,0,2],wolf:[26,1,3],husk:[40,2,4],bandit:[65,2,8]}
    const [c,g,a]=loot[kind]??[20,0,2]; set({kills:get().kills+1,coins:get().coins+c,gems:get().gems+g,ammo:get().ammo+a,hitMark:Date.now()})
    showToast(set,`⚔️ هزمت العدو! +${c} 🪙${g?` +${g} 💎`:''} +${a} ذخيرة`); jsfxrCoin(); checkQuests(set,get); persist(get()) },
  openChest: (i) => { const s=get(); if(i<0||s.chestsOpened.includes(i)) return
    set({chestsOpened:[...s.chestsOpened,i],coins:s.coins+90,gems:s.gems+3,ammo:s.ammo+12,potions:s.potions+1})
    showToast(set,'🧰 صندوق كنز! +90 🪙 +3 💎 +12 ذخيرة +جرعة',4200); jsfxrCoin(); checkQuests(set,get); persist(get()) },
  toggleShop: (open) => set({shopOpen: open ?? !get().shopOpen}),
  talkNpc: (npcTalk) => set({npcTalk}),
  respawn: () => { set({health:get().maxHealth,dead:false,coins:Math.max(0,get().coins-20)}); showToast(set,'🏡 صحيت في القرية (-20 🪙)'); persist(get()) },
}))
