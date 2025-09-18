// Date utilities (pure) — enforced single day granularity.
/** One day in milliseconds */
export const MS_DAY = 86400000;
/** Parse a YYYY-MM-DD string into Date at UTC midnight */
export function parseDate(str){ return new Date(str + 'T00:00:00Z'); }
/** Inclusive day difference between two date strings */
export function daysBetween(a,b){ return (parseDate(b)-parseDate(a))/MS_DAY; }
/** Return new Date advanced by integer (or fractional) days */
export function addDaysDate(date, days){ return new Date(date.getTime() + days*MS_DAY); }
/** Add days to a date string and return formatted string */
export function addDaysStr(str, days){ return fmt(addDaysDate(parseDate(str), days)); }
/** Format Date -> YYYY-MM-DD */
export function fmt(date){ return date.toISOString().slice(0,10); }
/** Ensure start <= end returning possibly swapped pair */
export function clampDateOrder(startStr,endStr){ const s=parseDate(startStr); const e=parseDate(endStr); if(e<s) return {start:fmt(e), end:fmt(s)}; return {start:startStr,end:endStr}; }
/** Compute overall min/max range across items */
export function getRange(items){ if(!items.length) return null; let min=parseDate(items[0].start), max=parseDate(items[0].end); for(const it of items){ const s=parseDate(it.start); const e=parseDate(it.end); if(s<min) min=s; if(e>max) max=e; } return { start:min, end:max }; }
