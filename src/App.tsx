import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene, { input } from './components/Scene'
import { useGame } from './game/store'
import { palette } from './game/palette'
import { beaconName, companionIdle, currentLang, setLang, t } from './i18n'
import { CHEST_POS, NPCS, OUTFITS, QUESTS, WEAPONS, ZONES } from './game/data'
import { BEACON_POS } from './game/store'

export default function App() {
  const s = useGame()
  const [started, setStarted] = useState(() => typeof location !== 'undefined' && !!new URLSearchParams(location.search).get('shot'))
  const [showQuests, setShowQuests] = useState(false)
  const joyRef = useRef<HTMLDivElement>(null)
  const count = s.beacons.filter(Boolean).length
  void s.langTick // re-render on language switch

  useEffect(() => { void s.hydrate() }, []) // eslint-disable-line
  useEffect(() => { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar' }, [])

  // Companion «طنين» idle chatter — offline authored lines only.
  useEffect(() => {
    if (!started) return
    if (!s.companion) s.sayCompanion(companionIdle(0))
    const id = setInterval(() => s.idleCompanion(), 26000)
    return () => clearInterval(id)
  }, [started]) // eslint-disable-line

  const objective = s.ending
    ? t('objective.done')
    : count < 3
      ? t('objective.beacons', { count })
      : t('objective.obelisk')

  const joy = (e: React.PointerEvent) => {
    const el = joyRef.current; if (!el) return
    const r = el.getBoundingClientRect()
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
    input.x = Math.max(-1, Math.min(1, dx))
    input.z = Math.max(-1, Math.min(1, dy))
  }
  const joyEnd = () => { input.x = 0; input.z = 0 }

  const toggleLang = async () => {
    await setLang(currentLang() === 'ar' ? 'en' : 'ar')
    s.bumpLang()
  }

  const endingKey = s.endingId || 'release'

  return (
    <div className="app" style={{ ['--accent' as any]: palette.accent, ['--pulse' as any]: palette.pulse }}>
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [0, 9.5, 18], fov: 52 }} gl={{ antialias: true }}>
        <Suspense fallback={null}><Scene /></Suspense>
      </Canvas>

      <header className="hud top">
        <div>
          <h1>{t('title')}</h1>
          <p className="sub">{t('subtitle')}</p>
        </div>
        <div className="chips">
          <span className="chip" data-testid="beacons">📡 {count}/3</span>
          <span className="chip" data-testid="wallet">🪙 {s.coins} · 💎 {s.gems}</span>
          <span className="chip">❤️ {s.health}/{s.maxHealth}</span>
          <span className="chip">🔫 {s.ammo} · 🧪 {s.potions}</span>
          <button className="chip btn" onClick={() => setShowQuests(!showQuests)}>🏆 {currentLang()==='ar'?'المهام':'Quests'}</button>
          <button className="chip btn" onClick={() => s.toggleShop(true)}>🛒 {currentLang()==='ar'?'المتجر':'Shop'}</button>
          <span className="chip dim">{s.recastStatus}</span>
          <button className="chip btn" onClick={() => void toggleLang()} aria-label="Language / اللغة">{t('hud.lang')}</button>
          <button className="chip btn" onClick={s.toggleMute} aria-label={t('hud.sound')}>{s.muted ? '🔇' : '🔊'}</button>
          <button className="chip btn" onClick={() => void s.reset()}>{t('hud.reset')}</button>
        </div>
      </header>

      <div className="hud objective" data-testid="objective">{objective}</div>
      {s.toast && <div className="hud toast">{s.toast}</div>}
      <div className="hud minimap" data-testid="minimap">
        <div className="zone-name">📍 {s.zone}</div>
        <svg viewBox="-60 -60 120 120">
          <circle cx="0" cy="0" r="56" fill="rgba(67,160,71,.35)" stroke="rgba(180,255,190,.6)" />
          <ellipse cx="-38" cy="10" rx="15" ry="10.5" fill="rgba(42,157,184,.85)" />
          <ellipse cx="31" cy="4" rx="6.5" ry="4.6" fill="rgba(42,157,184,.8)" />
          <g stroke="#3a3f46" strokeWidth="3.4" strokeLinecap="round">
            <line x1="0" y1="44" x2="0" y2="-40" /><line x1="-22" y1="24" x2="22" y2="24" />
            <line x1="0" y1="-2" x2="-33" y2="-2" /><line x1="0" y1="-14" x2="35" y2="-14" />
            <line x1="0" y1="36" x2="26" y2="36" />
          </g>
          <g stroke="#f7e9a0" strokeWidth="0.7" strokeDasharray="2.4 2.4">
            <line x1="0" y1="44" x2="0" y2="-40" /><line x1="-22" y1="24" x2="22" y2="24" />
          </g>
          {ZONES.map(z=><circle key={z.name} cx={z.pos[0]} cy={z.pos[1]} r="3.2" fill={z.color} />)}
          {BEACON_POS.map(([x,,z],i)=><circle key={i} cx={x} cy={z} r="2.6" fill={s.beacons[i]?'#51d88a':'#fff'} />)}
          {CHEST_POS.map(([x,z],i)=>!s.chestsOpened.includes(i)&&<rect key={i} x={x-1.6} y={z-1.6} width="3.2" height="3.2" fill="#ffd76a" />)}
          <circle cx="0" cy="0" r="2.8" fill="#ff8c42" />
          <circle cx={s.playerPos[0]} cy={s.playerPos[1]} r="3.4" fill="#fff" stroke="#241505" strokeWidth="1.4" />
        </svg>
      </div>
      <div className="hud healthbar"><div style={{width: `${s.health}%`}} /></div>
      {showQuests && <div className="hud quests" data-testid="quests">
        <b>🏆 {currentLang()==='ar'?'المهام والمكافآت':'Quests & Rewards'}</b>
        {QUESTS.map(q=>{const cur=q.metric==='kills'?s.kills:q.metric==='beacons'?count:s.chestsOpened.length; const done=s.questsClaimed.includes(q.id)
          return <div key={q.id} className={done?'q done':'q'}>{done?'✅':'⬜'} {currentLang()==='ar'?q.name:q.nameEn} ({Math.min(cur,q.goal)}/{q.goal}) · +{q.reward}🪙 +{q.gems}💎</div>})}
        <div className="q">⚔️ {currentLang()==='ar'?'أعداء مهزومون':'Foes defeated'}: {s.kills}</div>
      </div>}

      {started && s.companion && !s.dialogue && !s.memory && !s.ending && (
        <div className="hud companion" data-testid="companion">
          <span className="companion-name">🛸 {t('companion.name')}</span> {s.companion}
        </div>
      )}

      {(s.nearBeacon >= 0 && !s.beacons[s.nearBeacon] && !s.memory) && (
        <button className="hud prompt" onClick={() => s.activateBeacon(s.nearBeacon)}>
          {t('hud.activate', { name: beaconName(s.nearBeacon) })}
        </button>
      )}
      {s.nearChest >= 0 && !s.chestsOpened.includes(s.nearChest) && (
        <button className="hud prompt" onClick={() => s.openChest(s.nearChest)}>🧰 {currentLang()==='ar'?'افتح صندوق الكنز (E)':'Open treasure chest (E)'}</button>
      )}
      {s.nearShop && !s.shopOpen && s.nearChest < 0 && (
        <button className="hud prompt" onClick={() => s.toggleShop(true)}>🛒 {currentLang()==='ar'?'متجر ليلى: لبس وسلاح وجرعات (E)':'Layla shop (E)'}</button>
      )}
      {s.nearNpc && s.nearNpc !== 'layla' && !s.npcTalk && s.nearChest < 0 && (
        <button className="hud prompt" onClick={() => s.talkNpc(s.nearNpc)}>💬 {currentLang()==='ar'?'كلم':'Talk'} {NPCS.find(n=>n.id===s.nearNpc)?.name} (E)</button>
      )}
      {s.nearObelisk && !s.dialogue && !s.ending && !s.memory && (
        <button className="hud prompt" onClick={s.openObelisk}>{t('hud.talkObelisk')}</button>
      )}

      <div className="hud controls-hint">{t('hud.controls')}</div>

      <div className="touch">
        <div ref={joyRef} className="joystick" onPointerDown={joy} onPointerMove={(e) => e.buttons && joy(e)}
          onPointerUp={joyEnd} onPointerCancel={joyEnd} onPointerLeave={joyEnd}><span /></div>
        <div className="touch-btns">
          <button onPointerDown={() => { input.jump = true }}>{t('hud.jump')}</button>
          <button onPointerDown={() => { input.interact = true }}>E</button>
          <button className="atk" onPointerDown={() => { input.attack = true }}>🔫</button>
          <button onPointerDown={() => s.usePotion()}>🧪</button>
        </div>
      </div>

      {s.shopOpen && (
        <div className="overlay"><div className="card shop" role="dialog" data-testid="shop">
          <h2>🛒 {currentLang()==='ar'?'متجر ليلى':'Layla Shop'} · 🪙 {s.coins} 💎 {s.gems}</h2>
          <h3>👕 {currentLang()==='ar'?'اللبس':'Outfits'}</h3>
          <div className="shop-grid">{OUTFITS.map(o=><button key={o.id} className={s.outfit===o.id?'item sel':'item'} onClick={()=>s.buy('outfit',o.id)}>
            <span className="swatch" style={{background:o.coat}} />{o.icon} {currentLang()==='ar'?o.name:o.nameEn}<small>{s.ownedOutfits.includes(o.id)?(s.outfit===o.id?'✅ لابسه':'البسه'):`🪙 ${o.price}`}</small></button>)}</div>
          <h3>🔫 {currentLang()==='ar'?'الأسلحة':'Weapons'}</h3>
          <div className="shop-grid">{WEAPONS.map(w=><button key={w.id} className={s.weapon===w.id?'item sel':'item'} onClick={()=>s.buy('weapon',w.id)}>
            {w.icon} {currentLang()==='ar'?w.name:w.nameEn}<small>DMG {w.damage} · {s.ownedWeapons.includes(w.id)?(s.weapon===w.id?'✅ في إيدك':'امسكه'):`🪙 ${w.price}`}</small></button>)}</div>
          <h3>🧪 {currentLang()==='ar'?'إمدادات':'Supplies'}</h3>
          <div className="shop-grid">
            <button className="item" onClick={()=>s.buy('potion')}>🧪 جرعة علاج<small>🪙 30 · عندك {s.potions}</small></button>
            <button className="item" onClick={()=>s.buy('food')}>🍖 أكل<small>🪙 15 · عندك {s.food}</small></button>
            <button className="item" onClick={()=>s.buy('ammo')}>🔫 ذخيرة ×24<small>🪙 20 · عندك {s.ammo}</small></button>
          </div>
          <button className="primary" onClick={()=>s.toggleShop(false)}>{currentLang()==='ar'?'اقفل المتجر':'Close shop'}</button>
        </div></div>
      )}
      {s.npcTalk && (()=>{const n=NPCS.find(x=>x.id===s.npcTalk); if(!n) return null; return (
        <div className="overlay"><div className="card" role="dialog" data-testid="npc">
          <div className="ending-icon">🧕</div><h2>{currentLang()==='ar'?n.name:n.nameEn}</h2>
          {(currentLang()==='ar'?n.lines:n.linesEn).map((l,i)=><p key={i} className="line">{l}</p>)}
          <button className="primary" onClick={()=>s.talkNpc('')}>{currentLang()==='ar'?'تمام، شكرًا':'Thanks'}</button>
        </div></div>)})()}
      {s.memory && (
        <div className="overlay">
          <div className="card memory" role="dialog" aria-label={s.memory.name} data-testid="memory">
            <div className="ending-icon">📡</div>
            <h2>{t('dialogue.memoryTitle', { name: s.memory.name })}</h2>
            <p className="line">{s.memory.voice}</p>
            <p className="line whisper">{s.memory.echo}</p>
            <p className="line whisper">🛸 {t('companion.name')}: {s.companion}</p>
            <button className="primary" onClick={s.closeMemory}>{t('dialogue.memoryClose')}</button>
          </div>
        </div>
      )}

      {s.dialogue && (
        <div className="overlay">
          <div className="card" role="dialog" aria-label={t('dialogue.title')}>
            <h2>{t('dialogue.title')}</h2>
            {s.dialogue.lines.map((l, i) => <p key={i} className="line">{l}</p>)}
            {s.dialogue.whisper && (
              <p className="line whisper" data-testid="whisper">🛸 {t('companion.name')}: {s.dialogue.whisper}</p>
            )}
            <div className="choices">
              {s.dialogue.choices.map((c) => (
                <button key={c.index} onClick={() => s.choose(c.index)}>{c.text}</button>
              ))}
            </div>
            <button className="ghost" onClick={s.closeDialogue}>{t('dialogue.leave')}</button>
          </div>
        </div>
      )}

      {s.ending && (
        <div className="overlay">
          <div className="card ending" role="dialog" aria-label={t('ending.' + endingKey + '.title')} data-testid="ending">
            <div className="ending-icon">{t('ending.' + endingKey + '.icon')}</div>
            <h2>{t('ending.' + endingKey + '.title')}</h2>
            <p className="line">{s.ending}</p>
            <p className="line whisper">🛸 {t('companion.name')}: {s.companion}</p>
            <p className="saved">{t('ending.saved')}</p>
            <button className="primary" onClick={() => void s.reset()}>{t('ending.again')}</button>
          </div>
        </div>
      )}

      {!started && (
        <div className="overlay">
          <div className="card intro">
            <div className="ending-icon">🌳</div>
            <h2>{t('title')}</h2>
            <p className="line">{t('intro.body')}</p>
            <p className="saved">{t('intro.controls')}</p>
            <button className="primary" disabled={!s.ready} onClick={() => setStarted(true)}>
              {s.ready ? t('intro.start') : t('intro.loading')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
