// Layout math kept isolated for DRY & testability.
import { parseDate, MS_DAY } from './date.js';

/** Convert zoom model (days per 100px) to pixels per day */
export function computePxPerDay(zoomDaysPer100Px){ return 100/zoomDaysPer100Px; }
/** Day offset of target relative to base Date */
export function dayOffset(baseDate, targetStr){ return (parseDate(targetStr)-baseDate)/MS_DAY; }
/** Compute width in pixels of inclusive date span */
export function widthInclusiveDays(startStr,endStr,pxPerDay){ const wDays = (parseDate(endStr)-parseDate(startStr))/MS_DAY + 1; return Math.max(4, wDays*pxPerDay - 2); }
