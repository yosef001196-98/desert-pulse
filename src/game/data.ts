export interface Weapon { id: string; name: string; nameEn: string; price: number; damage: number; range: number; cooldown: number; color: string; icon: string }
export const WEAPONS: Weapon[] = [
  { id: 'revolver', name: 'مسدس الرحالة', nameEn: 'Traveler Revolver', price: 0, damage: 34, range: 18, cooldown: 0.42, color: '#8a8f98', icon: '🔫' },
  { id: 'rifle', name: 'بندقية الوادي', nameEn: 'Canyon Rifle', price: 180, damage: 58, range: 30, cooldown: 0.8, color: '#6e4a26', icon: '🎯' },
  { id: 'golden', name: 'المسدس الذهبي', nameEn: 'Golden Revolver', price: 450, damage: 95, range: 24, cooldown: 0.3, color: '#f2c14e', icon: '✨' },
]
export interface Outfit { id: string; name: string; nameEn: string; price: number; coat: string; hat: string; scarf: string; icon: string }
export const OUTFITS: Outfit[] = [
  { id: 'explorer', name: 'زي المستكشف', nameEn: 'Explorer', price: 0, coat: '#31556e', hat: '#6e4a26', scarf: '#c94f38', icon: '🧭' },
  { id: 'crimson', name: 'عباءة القرمزي', nameEn: 'Crimson Cloak', price: 120, coat: '#8e2434', hat: '#2b2b33', scarf: '#f2c14e', icon: '🧣' },
  { id: 'oasis', name: 'زي الواحة', nameEn: 'Oasis Garb', price: 220, coat: '#1f7a6d', hat: '#e8dcc0', scarf: '#2ec4b6', icon: '🌴' },
  { id: 'royal', name: 'زي أمير الرمال', nameEn: 'Prince of Sands', price: 500, coat: '#4b2e83', hat: '#f2c14e', scarf: '#ff5d8f', icon: '👑' },
]
export const CHEST_POS: [number, number][] = [[-34, 8], [36, 14], [-16, -34], [22, -36], [44, -28], [-44, -16]]
export const CAMP_POS: [number, number] = [0, 26]
export const SHOP_POS: [number, number] = [5, 24]
export interface Npc { id: string; name: string; nameEn: string; pos: [number, number]; color: string; lines: string[]; linesEn: string[] }
export const NPCS: Npc[] = [
  { id: 'salim', name: 'سالم الحارس', nameEn: 'Salim the Guard', pos: [-4, 23], color: '#7a4a2b', lines: ['الصحراء ساكتة من ميت سنة… بس الوحوش صحيت قبلنا.', 'لو قتلت خمس وحوش، المخيم هيتنفس. وهديك مكافأة.'], linesEn: ['The desert slept a hundred years… the beasts woke first.', 'Clear five beasts and the camp will breathe again.'] },
  { id: 'layla', name: 'ليلى التاجرة', nameEn: 'Layla the Trader', pos: [5, 22.4], color: '#8e2434', lines: ['عندي لبس وسلاح وجرعات. الذهب بيحب اللي بيستكشف!', 'الصناديق القديمة في الوادي والواحة فيها كنوز.'], linesEn: ['Clothes, weapons, potions — gold loves explorers!', 'Old chests hide in the canyon and oasis.'] },
  { id: 'omar', name: 'عمر العجوز', nameEn: 'Old Omar', pos: [-8, 29], color: '#31556e', lines: ['السامعون ما ماتوش… أصواتهم نايمة في الحجر.', 'اسمع المنارات التلاتة، وبعدين قرر قلبك يقدر يشيل إيه.'], linesEn: ['The Listeners never died… their voices sleep in stone.', 'Hear the three beacons, then decide what your heart can carry.'] },
]
export interface Quest { id: string; name: string; nameEn: string; goal: number; reward: number; gems: number; metric: 'kills' | 'beacons' | 'chests' }
export const QUESTS: Quest[] = [
  { id: 'beasts', name: 'طهّر المخيم: اقتل 5 وحوش', nameEn: 'Clear the camp: defeat 5 beasts', goal: 5, reward: 150, gems: 3, metric: 'kills' },
  { id: 'beacons', name: 'أيقظ المنارات الثلاث', nameEn: 'Light the three beacons', goal: 3, reward: 200, gems: 5, metric: 'beacons' },
  { id: 'chests', name: 'افتح 3 صناديق كنز', nameEn: 'Open 3 treasure chests', goal: 3, reward: 180, gems: 4, metric: 'chests' },
  { id: 'hunter', name: 'صياد الأساطير: اقتل 15 عدوًا', nameEn: 'Legend hunter: defeat 15 foes', goal: 15, reward: 400, gems: 10, metric: 'kills' },
]
export const ZONES = [
  { name: 'مخيم القرية', nameEn: 'Village Camp', pos: [0, 26] as [number, number], color: '#f2c14e' },
  { name: 'الواحة', nameEn: 'Oasis', pos: [-36, 6] as [number, number], color: '#2ec4b6' },
  { name: 'الوادي الصخري', nameEn: 'Canyon', pos: [38, -6] as [number, number], color: '#e07a3f' },
  { name: 'أطلال السامعين', nameEn: 'Listener Ruins', pos: [0, -30] as [number, number], color: '#b388ff' },
]
