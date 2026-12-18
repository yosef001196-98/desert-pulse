/// <reference types="vite/client" />
declare module "*.json" { const v: any; export default v }
declare module 'fastnoise-lite' { const F: any; export default F }
declare module 'culori' { export const formatHex: (c: any) => string | undefined; export const oklch: (c: any) => any }
