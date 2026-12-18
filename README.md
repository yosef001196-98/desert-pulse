# 🌳 GREEN PULSE — نبضة خضراء (v2.0)

لعبة استكشاف 3D كاملة للأندرويد في **وادٍ أخضر حي** — لا صحراء بعد اليوم:
قرية بمبانٍ مفصلة (بيوت، متجر ليلى، دار البلدية ببرج ساعة)، **طرق أسفلت حقيقية**
بخطوط وأرصفة وأعمدة إنارة، **بحيرة كبيرة** بماء متحرك ورصيف خشبي ومركب وشلال،
غابات كثيفة وحقول ومزارع وزهور، وقتال وحوش وقطاع طرق، ذهب وجواهر ومكافآت،
متجر لبس وأسلحة، مهام، صناديق كنز، 3 أبراج إشارة بذكريات (فنار البحيرة، برج الغابة
الحجري، برج المراقبة الخشبي)، مسلة بسؤالين و3 نهايات، ورفيقك طنين.
عربي RTL + English، أوفلاين بالكامل.

## 📱 تحميل اللعبة (APK)
نزّل `Green-Pulse.apk` من صفحة الـReleases (v2.0)، دوس عليه، اسمح بالتثبيت من
المتصفح/الملفات لو أندرويد طلب، وبعدين Install وافتح **Green Pulse**.
اللعبة أفقية ملء الشاشة وتشتغل من غير إنترنت.

## 🎮 التحكم
- موبايل: عصاية لمس للحركة + أزرار نط / E تفاعل / 🔫 نار / 🧪 علاج
- كمبيوتر: WASD حركة · Shift جري · Space نط · E تفاعل · F إطلاق نار · Q علاج

## 🛠️ البناء
```bash
npm install
npm run dev        # تطوير
npm run build      # بناء الويب
bash build-apk.sh  # بناء APK (يحتاج JDK17 + Android SDK 34)
node tests/tour.mjs  # لقطات QA: قرية/بحيرة/غابة/ساحة
```

## 🧰 التقنيات
React + TypeScript + Vite · React Three Fiber + Drei + Postprocessing · Rapier physics ·
Blender GLB models · Ink branching story · Zustand + Dexie saves · FastNoiseLite terrain ·
canvas-generated PBR-ish textures (grass/asphalt/brick/roof/wood/stone) · animated water shader ·
instanced forest/vegetation · Recast navmesh · Tone.js/jsfxr procedural SFX · i18next (ar/en)
