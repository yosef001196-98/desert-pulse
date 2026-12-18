# 🏜️ DESERT PULSE — نبض الصحراء

لعبة استكشاف 3D كاملة للأندرويد: عالم صحراوي واسع (مخيم قرية، واحة، وادي صخري، أطلال السامعين)،
قتال وحوش وقطاع طرق، ذهب وجواهر ومكافآت، متجر لبس وأسلحة، مهام، صناديق كنز،
3 منارات بذكريات، مسلة بسؤالين و3 نهايات، ورفيقك طنين. عربي RTL + English، أوفلاين بالكامل.

## 📱 تحميل اللعبة (APK)
نزّل `Desert-Pulse.apk` من صفحة الـReleases، دوس عليه، اسمح بالتثبيت من المتصفح/الملفات لو أندرويد طلب،
وبعدين Install وافتح **Desert Pulse**. اللعبة أفقية ملء الشاشة وتشتغل من غير إنترنت.

## 🎮 التحكم
- موبايل: عصاية لمس للحركة + أزرار نط / E تفاعل / 🔫 نار / 🧪 علاج
- كمبيوتر: WASD حركة · Shift جري · Space نط · E تفاعل · F إطلاق نار · Q علاج

## 🛠️ البناء
```bash
npm install
npm run dev        # تطوير
npm run build      # بناء الويب
bash build-apk.sh  # بناء APK (يحتاج JDK17 + Android SDK 34)
```

## 🧰 التقنيات
React + TypeScript + Vite · React Three Fiber + Drei + Postprocessing · Rapier physics ·
Blender GLB models · Ink branching story · Zustand + Dexie saves · FastNoiseLite terrain ·
three-bvh-csg · InstancedMesh2 · Recast navmesh · Tone.js/jsfxr procedural SFX · i18next (ar/en)
