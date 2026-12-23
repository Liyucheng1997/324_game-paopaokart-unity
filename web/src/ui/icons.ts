import type { ItemId } from '../sim/race.ts';
const w = (s: string) => `<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round">${s}</svg>`;
export const ICON: Record<ItemId, string> = {
  booster: w('<path d="M32 4c10 12 18 20 18 34a18 18 0 0 1-36 0c0-7 4-11 7-15 1 5 4 7 6 7 0-10 0-17 5-26z" fill="#1b8bff" stroke="#bfeaff" stroke-width="3"/><path d="M32 30c5 6 8 9 8 15a8 8 0 0 1-16 0c0-6 4-9 8-15z" fill="#e9fbff"/>'),
  missile: w('<path d="M44 6c8 0 13 1 13 1s2 6 1 13c-1 8-8 17-18 26L22 28C30 16 38 7 44 6z" fill="#fff" stroke="#d9dce8" stroke-width="2"/><path d="M57 7s2 6 1 13L45 7c7-1 12 0 12 0zM24 26 11 29 5 41l14-3zM39 41l-2 14-12 5 2-14z" fill="#ff3d30"/><circle cx="42" cy="22" r="5.5" fill="#2a3352"/><path d="M19 38c-7 2-10 8-11 18 10-1 16-4 18-11z" fill="#ffb21a"/>'),
  bomb: w('<circle cx="30" cy="38" r="21" fill="#1c86ff" stroke="#a9dcff" stroke-width="3"/><path d="M17 40c5-6 9 4 14-1s8 2 13-1c1 10-6 17-14 17S17 50 17 40z" fill="#bfeaff"/><path d="m43 20 6-6m0 0c4-5 9-2 8 3" stroke="#fff" stroke-width="4"/><circle cx="22" cy="28" r="4" fill="#fff"/>'),
  banana: w('<path d="M46 6c4 0 6 3 5 6-1 3 4 10 3 20C52 48 36 60 14 56c-5-1-6-6-1-7 16-3 25-12 29-27 2-7 0-15 4-16z" fill="#ffd21f" stroke="#b97a00" stroke-width="3"/><path d="M46 7c3-1 5 2 5 5l-6-1zM13 50c-4 1-3 5 0 6z" fill="#6b3d10"/>'),
  shield: w('<path d="M32 5 54 13v17c0 15-9 24-22 30C19 54 10 45 10 30V13z" fill="#ffb51a" stroke="#fff0b8" stroke-width="3"/><path d="m32 17 4.6 9.5 10.4 1.4-7.6 7.2 1.9 10.3-9.3-5-9.3 5 1.9-10.3-7.6-7.2 10.4-1.4z" fill="#fff"/>'),
  magnet: w('<path d="M12 10h13v23a7 7 0 0 0 14 0V10h13v23a20 20 0 0 1-40 0z" fill="#ff3d4a" stroke="#ffd0d4" stroke-width="2.5"/><path d="M12 10h13v10H12zM39 10h13v10H39z" fill="#f3f5fb"/><path d="M6 44 1 48M58 44l5 4M32 57v6" stroke="#ffd43a" stroke-width="3.5"/>'),
};
export const ITEM_NAME: Record<ItemId, string> = { booster: '加速器', missile: '导弹', bomb: '水泡弹', banana: '香蕉皮', shield: '守护盾', magnet: '磁铁' };
