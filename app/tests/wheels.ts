import type { Point } from '../src/shared/geometry';
import type { Desk } from './desk';
import { ASPECT, type Player } from './player';

export const toward = (degrees: number, length: number): Point => ({ x: Math.cos((degrees * Math.PI) / 180) * length, y: Math.sin((degrees * Math.PI) / 180) * length });
/** Đi từ giữa khung hình ra một hướng, cùng một quãng dù khung hình không vuông. */
export const out = (degrees: number, length = 0.05): Point => { const { x, y } = toward(degrees, length); return { x: 0.5 + x / ASPECT, y: 0.5 + y }; };
/** Chụm ngón cái với ngón trỏ như lúc bấm chuột. */
export const tap = (p: Player) => p.to('pinch', 90).hold(60).to('point', 90).hold(120);
/** Gập về chỉ một ngón, rồi đưa về một ô. */
export const point = (degrees: number) => (p: Player) => p.to('point').hold(300).move(out(degrees), 200).hold(200);

export const lit = (desk: Desk) => desk.views.at(-1)?.wheel?.lit;
export const isOpen = (desk: Desk) => desk.state.wheel !== null;
/** Các ô đã lấy, theo thứ tự: vòng nào, ô nào, và có ra việc không. */
export const picks = (desk: Desk) => desk.views.flatMap(({ picked, act }) => (picked ? [[picked.ring, picked.slot, act]] : []));
