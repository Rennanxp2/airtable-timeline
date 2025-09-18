import { fmt, parseDate } from './date.js';

/** Normalize raw items that may use initDate/endDate or start/end.
 * Accepts array of objects and returns new array with keys {id,start,end,name}.
 * If both naming styles exist, prefers explicit start/end.
 */
export function normalizeItems(raw){
  return raw.map(r => {
    const startSrc = r.start || r.initDate;
    const endSrc = r.end || r.endDate;
    const name = r.name || r.title || r.label || String(r.id);
    if(!startSrc || !endSrc) throw new Error('Item missing start/end (or initDate/endDate).');
    const start = fmt(parseDate(startSrc));
    const end = fmt(parseDate(endSrc));
    return { id: r.id, start, end, name };
  });
}
