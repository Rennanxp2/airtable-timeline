/**
 * Assign items to the minimum number of horizontal lanes so that within a lane
 * items do not visually overlap. If one item ends strictly before another begins
 * they can share a lane. Optionally provide a padding (in days) to relax packing
 * so very small items still have room for a label.
 *
 * The function is pure: it does not mutate the input array.
 *
 * @param {Array<{id:number|string,start:string,end:string,name:string}>} items
 * @param {object} [opts]
 * @param {number} [opts.labelPadDays=0] - extra days added to each item's effective width (end) when computing collisions to allow label space.
 * @returns {Array<Array<object>>} lanes - array of lanes; each lane is an array of items in chronological order.
 */
export function assignLanes(items, opts = {}) {
    const { labelPadDays = 0 } = opts;
    // Clone & sort by start then by (end-start) length to place shorter tasks earlier when equal start.
    const sorted = [...items].sort((a, b) => {
        const sa = new Date(a.start).getTime();
        const sb = new Date(b.start).getTime();
        if (sa !== sb) return sa - sb;
        return new Date(a.end) - new Date(b.end);
    });

    const lanes = [];

    function canFollow(prev, next) {
        // Add label padding to prev end.
        const prevEnd = new Date(prev.end).getTime() + labelPadDays * 86400000;
        const nextStart = new Date(next.start).getTime();
        return prevEnd < nextStart; // strictly less => touching dates (same day) still considered overlap for clarity
    }

    for (const item of sorted) {
        let placed = false;
        for (const lane of lanes) {
            const last = lane[lane.length - 1];
            if (canFollow(last, item)) {
                lane.push(item);
                placed = true;
                break;
            }
        }
        if (!placed) lanes.push([item]);
    }
    return lanes;
}

/** Convenience utility: returns min/max date across items */
export function getDateRange(items) {
    if (!items.length) return null;
    let min = new Date(items[0].start), max = new Date(items[0].end);
    for (const it of items) {
        const s = new Date(it.start); const e = new Date(it.end);
        if (s < min) min = s; if (e > max) max = e;
    }
    return { start: min, end: max };
}

/** Add days (integer) to a Date producing a new Date */
export function addDays(date, days) {
    return new Date(date.getTime() + days * 86400000);
}

/** Format YYYY-MM-DD */
export function fmt(date) {
    return date.toISOString().slice(0,10);
}

export default assignLanes;
