import React, { useReducer, useMemo, useRef, useEffect, useState, useLayoutEffect } from 'react';
import { getRange, addDaysDate, fmt, parseDate, MS_DAY } from '../utils/date.js';
import { computePxPerDay, dayOffset } from '../utils/layout.js';
import { timelineReducer, initialState, ActionTypes } from '../domain/timelineReducer.js';

// Sub components -----------------------------------------------------------
function Ruler({ start, end, pxPerDay, viewport, scrollLeft }) {
  // Virtualize ticks: only render range slightly expanded beyond viewport
  const totalDays = Math.round((end - start) / MS_DAY);
  const contentWidth = (totalDays + 1) * pxPerDay;
  const bufferPx = 500; // pre-render margin on each side
  const viewStartPx = scrollLeft - bufferPx;
  const viewEndPx = scrollLeft + viewport + bufferPx;
  const firstDay = Math.max(0, Math.floor(viewStartPx / pxPerDay));
  const lastDay = Math.min(totalDays, Math.ceil(viewEndPx / pxPerDay));
  const ticks = [];
  // Adaptive label density
  let stepLabel = 1;
  if (pxPerDay < 7) stepLabel = 2;
  if (pxPerDay < 4) stepLabel = 5;
  if (pxPerDay < 2.2) stepLabel = 10;
  if (pxPerDay < 1.2) stepLabel = 20;
  for (let day = firstDay; day <= lastDay; day++) {
    ticks.push(day);
  }
  return (
    <div className="tl-ruler" style={{ width: Math.ceil(contentWidth) }}>
      {ticks.map(dayIdx => {
        const d = new Date(start.getTime() + dayIdx * MS_DAY);
        const left = Math.round(dayIdx * pxPerDay) + 0.5;
        const showLabel = dayIdx % stepLabel === 0;
        const label = showLabel ? fmt(d) : '';
        return (
          <div key={dayIdx} className={'tl-tick'} style={{ left }} title={label || fmt(d)}>
            {showLabel && <span className="tl-tick-label">{label}</span>}
          </div>
        );
      })}
    </div>
  );
}

function ItemBar({
  item,
  left,
  width,
  isEditing,
  dragging,
  draftValue,
  onEditStart,
  onEditChange,
  onEditCommit,
  onEditCancel,
  onDragStart,
  onKey,
  selected
}) {
  const ariaLabel = `${item.name}, ${item.start} to ${item.end}`;
  return (
    <div
      className={'tl-item' + (dragging ? ' dragging' : '') + (selected ? ' selected' : '')}
      data-item-id={item.id}
      style={{ left, width }}
      role="row"
      aria-label={ariaLabel}
      tabIndex={isEditing ? -1 : 0}
      onDoubleClick={() => onEditStart(item)}
      onMouseDown={e => onDragStart(e, item, 'move')}
      onKeyDown={e => onKey(e, item)}
    >
      <div className="tl-item-label" role="gridcell">
        {isEditing ? (
          <input
            aria-label="Edit item name"
            autoFocus
            value={draftValue}
            onChange={e => onEditChange(e.target.value)}
            onBlur={onEditCommit}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                onEditCommit();
                // Return focus to the item container so keyboard nav resumes
                requestAnimationFrame(()=>{
                  const el = document.querySelector(`.tl-item[data-item-id="${item.id}"]`);
                  if(el) el.focus();
                });
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onEditCancel();
                requestAnimationFrame(()=>{
                  const el = document.querySelector(`.tl-item[data-item-id="${item.id}"]`);
                  if(el) el.focus();
                });
              }
            }}
          />
        ) : (
          item.name
        )}
      </div>
      <div
        className="tl-resizer start"
        aria-label="Resize start"
        role="button"
        tabIndex={-1}
        onMouseDown={e => onDragStart(e, item, 'resize-start')}
      />
      <div
        className="tl-resizer end"
        aria-label="Resize end"
        role="button"
        tabIndex={-1}
        onMouseDown={e => onDragStart(e, item, 'resize-end')}
      />
    </div>
  );
}

function LaneRow({ lane, top, height, startDate, pxPerDay, editingId, draftValue, drag, callbacks, onKey, laneRef, selection }) {
  return <div className="tl-lane" style={{ top, height }} role="rowgroup" aria-label={`Lane` } ref={laneRef}>
    {lane.map(item => {
      const startOff = dayOffset(startDate, item.start);
      const endOff = dayOffset(startDate, item.end) + 1;
      const left = startOff * pxPerDay;
      const width = Math.max(4, (endOff - startOff) * pxPerDay - 2);
      return <ItemBar key={item.id} item={item} left={left} width={width}
        isEditing={editingId===item.id} draftValue={draftValue} dragging={drag && drag.id===item.id}
        selected={selection?.includes(item.id)}
        {...callbacks} onKey={onKey} />;
    })}
  </div>;
}

// Main Timeline -----------------------------------------------------------
export default function Timeline({ items }) {
  const [state, dispatch] = useReducer(timelineReducer, items, initialState);
  const { items: data, zoomDaysPer100Px, editingId, editDraft, drag, autoReflow, selection } = state;
  const BASE_ZOOM_DAYS_PER_100PX = 7; // baseline for 1x multiplier
  const labelPadDays = 0.2; // const for now
  const containerRef = useRef(null);
  const lanesContainerRef = useRef(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [preview, setPreview] = useState(null); // { laneIndex, dayIndex }
  const [createDrag, setCreateDrag] = useState(null); // { laneIndex, startDayIndex, currentDayIndex }
  const [tooltip, setTooltip] = useState(null); // { x, y, text }
  const [marquee, setMarquee] = useState(null); // { x1, y1, x2, y2, originScrollLeft }

  // Derived model
  // Build lanes from explicit laneIndex on each item (free drag across lanes supported)
  const lanes = useMemo(() => {
    const grouped = new Map();
    for(const it of data){
      const idx = it.laneIndex || 0;
      if(!grouped.has(idx)) grouped.set(idx, []);
      grouped.get(idx).push(it);
    }
    // sort items within lane by start date for consistent rendering
    const laneArr = Array.from(grouped.entries()).sort((a,b)=>a[0]-b[0]).map(([,items])=> items.sort((a,b)=> new Date(a.start)-new Date(b.start)) );
    return laneArr;
  }, [data]);
  const rawRange = useMemo(() => getRange(data), [data]);
  const paddedRange = useMemo(() => {
    if (!rawRange) return null;
    const totalDays = (rawRange.end - rawRange.start) / MS_DAY;
    const pad = Math.max(1, Math.ceil(totalDays * 0.02));
    return { start: addDaysDate(rawRange.start, -pad), end: addDaysDate(rawRange.end, pad) };
  }, [rawRange]);
  const pxPerDay = computePxPerDay(zoomDaysPer100Px);
  const totalDays = paddedRange ? (paddedRange.end - paddedRange.start) / MS_DAY : 0;
  const timelineWidth = totalDays * pxPerDay;

  // Dynamic lane heights: measure after render
  const laneHeights = useRef([]); // numeric heights
  const [laneOffsets, setLaneOffsets] = useState([]); // cumulative top positions
  const laneRefs = useRef([]);
  laneRefs.current = lanes.map((_,i)=> laneRefs.current[i] || React.createRef());

  // Recalculate lane heights whenever lanes, data, editing draft, or zoom (pxPerDay) changes
  useLayoutEffect(()=>{
    const heights = laneRefs.current.map(r=> {
      if(!r.current) return 0;
      // Height = max(.tl-item heights) + top padding (4px) + bottom padding (4px)
      const items = Array.from(r.current.querySelectorAll('.tl-item'));
      let maxH = 0;
      for(const it of items){ maxH = Math.max(maxH, it.getBoundingClientRect().height); }
      return Math.max(40, maxH + 8); // ensure a sensible minimum similar to previous lane height
    });
    if(heights.some((h,i)=>h !== laneHeights.current[i])){
      laneHeights.current = heights;
      const offsets = [];
      let acc = 0;
      for(const h of heights){ offsets.push(acc); acc += h; }
      setLaneOffsets(offsets);
    }
  }, [lanes, data, editDraft, pxPerDay]);

  // Track scroll & resize for virtualization
  useEffect(()=>{
    const el = containerRef.current;
    if(!el) return;
    function handle(){
      setScrollLeft(el.scrollLeft);
      setViewportWidth(el.clientWidth);
    }
    handle();
    el.addEventListener('scroll', handle);
    window.addEventListener('resize', handle);
    return ()=>{
      el.removeEventListener('scroll', handle);
      window.removeEventListener('resize', handle);
    };
  }, []);

  // Wheel (Ctrl+wheel) zoom: use native listener with {passive:false} so we can prevent browser/page zoom.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    function onWheel(e) {
      if (!e.ctrlKey) return; // allow normal scrolling when ctrl not pressed
      e.preventDefault(); // stop browser zoom
      const next = zoomDaysPer100Px + (e.deltaY > 0 ? 1 : -1);
      dispatch({ type: ActionTypes.SET_ZOOM, value: Math.min(60, Math.max(0.5, next)) });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomDaysPer100Px]);

  const editCallbacks = {
    onEditStart: item => dispatch({ type: ActionTypes.START_EDIT, id: item.id, name: item.name }),
    onEditChange: val => dispatch({ type: ActionTypes.START_EDIT, id: editingId, name: val }),
    onEditCommit: () => dispatch({ type: ActionTypes.COMMIT_EDIT }),
    onEditCancel: () => dispatch({ type: ActionTypes.CANCEL_EDIT }),
    onDragStart: (e, item, dragType) => {
      e.stopPropagation();
      // Selection logic
      if(e.ctrlKey || e.metaKey){
        dispatch({ type: ActionTypes.TOGGLE_SELECT, id: item.id });
      } else if(!selection.includes(item.id)) {
        dispatch({ type: ActionTypes.SET_SELECTION, ids: [item.id] });
      }
      const container = containerRef.current;
      const rect = container ? container.getBoundingClientRect() : { left: 0 };
      const baseStartDate = paddedRange ? paddedRange.start : parseDate(item.start);
      const itemStartDay = dayOffset(baseStartDate, item.start);
      const origDurationDays = (parseDate(item.end) - parseDate(item.start)) / MS_DAY + 1;
      const pointerDay = (e.clientX - rect.left + (container ? container.scrollLeft : 0)) / pxPerDay;
      const anchorOffsetDays = dragType === 'move' ? pointerDay - itemStartDay : 0;
      // Group drag metadata
      let groupIds=null, groupOriginals=null;
      if(selection.length > 1 && selection.includes(item.id) && dragType === 'move'){
        groupIds = [...selection];
        groupOriginals = state.items.filter(it=> groupIds.includes(it.id)).map(it=> ({ id:it.id, start:it.start, end:it.end, laneIndex: it.laneIndex }));
      }
      dispatch({
        type: ActionTypes.START_DRAG,
        id: item.id,
        dragType,
        start: item.start,
        end: item.end,
        originX: e.clientX,
        baseStartDate,
        origDurationDays,
        anchorOffsetDays,
        origLane: item.laneIndex,
        groupIds,
        groupOriginals
      });
    }
  };

  // Global mouse listeners for drag
  useEffect(() => {
    function onMove(e) {
      if (!drag) return;
      e.preventDefault();
      if(!paddedRange) return;
      const container = containerRef.current;
      const rect = container ? container.getBoundingClientRect() : { left:0 };
      const pointerDay = (e.clientX - rect.left + (container ? container.scrollLeft : 0)) / pxPerDay;
      const baseStartDate = drag.baseStartDate || paddedRange.start;
      let nextStartDayIndex, nextEndDayIndex;
      const origStartDay = dayOffset(baseStartDate, drag.origStart);
      const origEndDay = dayOffset(baseStartDate, drag.origEnd);
      if(drag.type === 'move'){
        nextStartDayIndex = Math.round(pointerDay - drag.anchorOffsetDays);
        nextEndDayIndex = nextStartDayIndex + (drag.origDurationDays - 1);
      } else if(drag.type === 'resize-start') {
        nextStartDayIndex = Math.round(pointerDay);
        if(nextStartDayIndex > origEndDay) nextStartDayIndex = origEndDay;
        nextEndDayIndex = origEndDay;
      } else if(drag.type === 'resize-end') {
        nextEndDayIndex = Math.round(pointerDay);
        if(nextEndDayIndex < origStartDay) nextEndDayIndex = origStartDay;
        nextStartDayIndex = origStartDay;
      }
      if(nextStartDayIndex == null || nextEndDayIndex == null) return;
      const nextStartDate = addDaysDate(baseStartDate, nextStartDayIndex);
      const nextEndDate = addDaysDate(baseStartDate, nextEndDayIndex);
      const nextStart = fmt(nextStartDate);
      const nextEnd = fmt(nextEndDate);
      // Determine potential new lane when moving
      let nextLane;
      if(drag.type === 'move'){
        const lanesEl = lanesContainerRef.current;
        if(lanesEl){
          const lanesRect = lanesEl.getBoundingClientRect();
          const y = e.clientY - lanesRect.top;
          for(let i=0;i<laneOffsets.length;i++){
            const top = laneOffsets[i];
            const h = laneHeights.current[i] || 40;
            if(y >= top && y < top + h){
              nextLane = i;
              break;
            }
          }
        }
      }
      if(nextStart === drag.origStart && nextEnd === drag.origEnd && (typeof nextLane !== 'number' || nextLane === drag.origLane)) return;
      const payload = { type: ActionTypes.UPDATE_DRAG, nextStart, nextEnd };
      if(typeof nextLane === 'number') payload.nextLane = nextLane;
      dispatch(payload);
    }
    function onUp() {
      if (drag) dispatch({ type: ActionTypes.END_DRAG });
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [drag, pxPerDay, laneOffsets]);

  // Keyboard interactions: arrow move, Shift+arrow resize, +/- zoom, Enter edit, Esc cancel edit.
  function handleItemKey(e, item) {
    // If currently editing this item, let the input handle keys (except Escape which cancels)
    if (editingId && editingId === item.id) {
      if (e.key !== 'Escape') return;
    }
    const moveDelta = deltaDays =>
      dispatch({
        type: ActionTypes.START_DRAG,
        id: item.id,
        dragType: 'move',
        start: item.start,
        end: item.end,
        originX: 0,
      }) ||
      dispatch({ type: ActionTypes.UPDATE_DRAG, dayDelta: deltaDays }) ||
      dispatch({ type: ActionTypes.END_DRAG });
    const resize = (which, deltaDays) =>
      dispatch({
        type: ActionTypes.START_DRAG,
        id: item.id,
        dragType: which,
        start: item.start,
        end: item.end,
        originX: 0,
      }) ||
      dispatch({ type: ActionTypes.UPDATE_DRAG, dayDelta: deltaDays }) ||
      dispatch({ type: ActionTypes.END_DRAG });

    const chronologicalItems = data.slice().sort((a,b)=> new Date(a.start)-new Date(b.start) || a.id-b.id);
    const currentIndex = chronologicalItems.findIndex(it=>it.id===item.id);
    function extendSelection(direction){
      if(currentIndex === -1) return;
      let targetIndex = currentIndex + direction;
      if(targetIndex < 0 || targetIndex >= chronologicalItems.length) return;
      const targetId = chronologicalItems[targetIndex].id;
      let newSel = selection.slice();
      if(!newSel.includes(item.id)) newSel.push(item.id);
      if(!newSel.includes(targetId)) newSel.push(targetId);
      dispatch({ type: ActionTypes.SET_SELECTION, ids: newSel });
    }
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        if (e.altKey && e.shiftKey) {
          resize('resize-start', -1);
        } else if (e.shiftKey) {
          extendSelection(-1);
        } else {
          moveDelta(-1);
        }
        // Re-focus the same item after state update so focus isn't lost on re-render
        requestAnimationFrame(() => {
          const el = document.querySelector(`.tl-item[data-item-id="${item.id}"]`);
          if (el && document.activeElement !== el) el.focus();
        });
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (e.altKey && e.shiftKey) {
          resize('resize-end', 1);
        } else if (e.shiftKey) {
          extendSelection(1);
        } else {
          moveDelta(1);
        }
        requestAnimationFrame(() => {
          const el = document.querySelector(`.tl-item[data-item-id="${item.id}"]`);
          if (el && document.activeElement !== el) el.focus();
        });
        break;
      case 'Enter':
        e.preventDefault();
        editCallbacks.onEditStart(item);
        break;
      case 'Escape':
        if (editingId) {
          editCallbacks.onEditCancel();
        }
        break;
      case '+':
      case '=':
        dispatch({ type: ActionTypes.SET_ZOOM, value: Math.max(0.5, zoomDaysPer100Px - 1) });
        break;
      case '-':
        dispatch({ type: ActionTypes.SET_ZOOM, value: Math.min(60, zoomDaysPer100Px + 1) });
        break;
      default:
        break;
    }
  }

  // Multi-day creation global listeners
  useEffect(()=>{
    if(!createDrag) return;
    function onMove(e){
      if(!paddedRange) return;
      const container = containerRef.current; if(!container) return;
      const rect = container.getBoundingClientRect();
      const pointerDay = (e.clientX - rect.left + container.scrollLeft) / pxPerDay;
      const dayIndex = Math.max(0, Math.round(pointerDay));
      setCreateDrag(cd => cd ? { ...cd, currentDayIndex: dayIndex } : cd);
      setTooltip(prev => {
        const startIdx = createDrag.startDayIndex;
        const endIdx = dayIndex;
        const a = Math.min(startIdx,endIdx); const b = Math.max(startIdx,endIdx);
        const startDate = fmt(addDaysDate(paddedRange.start,a));
        const endDate = fmt(addDaysDate(paddedRange.start,b));
        const dur = (b-a)+1;
        return { x: e.clientX - rect.left + container.scrollLeft, y: (laneOffsets[createDrag.laneIndex]||0)+2, text: `${startDate} → ${endDate} (${dur}d)` };
      });
    }
    function onUp(){
      setTooltip(null);
      setCreateDrag(cd => {
        if(!cd || !paddedRange) return null;
        const a = Math.min(cd.startDayIndex, cd.currentDayIndex);
        const b = Math.max(cd.startDayIndex, cd.currentDayIndex);
        if(Math.abs(b-a) < 0) return null; // nothing
        // collision check: if any existing item in lane overlaps skip
        const laneItems = lanes[cd.laneIndex] || [];
        let collide = false;
        for(const it of laneItems){
          const s = dayOffset(paddedRange.start, it.start);
            const e = dayOffset(paddedRange.start, it.end);
            if(!(b < s || a > e)){ collide = true; break; }
        }
        if(!collide){
          const startDate = fmt(addDaysDate(paddedRange.start,a));
          const endDate = fmt(addDaysDate(paddedRange.start,b));
          const newId = Date.now();
          dispatch({ type: ActionTypes.ADD_ITEM, id: newId, start: startDate, end: endDate, laneIndex: cd.laneIndex, name: 'New item' });
        }
        return null;
      });
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return ()=>{
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [createDrag, paddedRange, pxPerDay, laneOffsets, lanes]);

  // Marquee selection global listeners
  useEffect(()=>{
    if(!marquee) return;
    function onMove(e){
      setMarquee(m=> m ? { ...m, x2: e.clientX, y2: e.clientY } : m);
    }
    function onUp(){
      // Compute affected items
      if(marquee){
        const container = containerRef.current; if(container){
          const rect = container.getBoundingClientRect();
          // Normalize box in container coordinates (include scroll for horizontal mapping)
          const xA = Math.min(marquee.x1, marquee.x2) - rect.left + container.scrollLeft;
          const xB = Math.max(marquee.x1, marquee.x2) - rect.left + container.scrollLeft;
          const yA = Math.min(marquee.y1, marquee.y2) - rect.top;
          const yB = Math.max(marquee.y1, marquee.y2) - rect.top;
          // Convert to day indices & lane intersections
          if(paddedRange){
            const startDay = Math.floor(xA / pxPerDay);
            const endDay = Math.ceil(xB / pxPerDay);
            // Determine lanes overlapped using laneOffsets & heights
            const laneIndices = [];
            laneOffsets.forEach((top,i)=>{
              const h = laneHeights.current[i] || 40;
              if(!(yB < top || yA > top + h)) laneIndices.push(i);
            });
            const selIds = [];
            laneIndices.forEach(i=>{
              const itemsInLane = lanes[i] || [];
              itemsInLane.forEach(it=>{
                const sIdx = dayOffset(paddedRange.start, it.start);
                const eIdx = dayOffset(paddedRange.start, it.end) + 1; // exclusive end for box compare
                if(!(eIdx < startDay || sIdx > endDay)) selIds.push(it.id);
              });
            });
            if(selIds.length){
              dispatch({ type: ActionTypes.SET_SELECTION, ids: Array.from(new Set(selIds)) });
            } else {
              dispatch({ type: ActionTypes.CLEAR_SELECTION });
            }
          }
        }
      }
      setMarquee(null);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp, { once:true });
    return ()=>{
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [marquee, laneOffsets, lanes, pxPerDay, paddedRange]);

  // Keyboard: Enter adds item at current preview location (if any)
  useEffect(()=>{
    function onKey(e){
      if(e.key === 'Enter' && preview && !createDrag){
        e.preventDefault();
        const base = paddedRange?.start; if(!base) return;
        const dateStr = fmt(addDaysDate(base, preview.dayIndex));
        const newId = Date.now();
        dispatch({ type: ActionTypes.ADD_ITEM, id: newId, start: dateStr, end: dateStr, laneIndex: preview.laneIndex, name: 'New item' });
      }
      if((e.key === 'Delete' || e.key === 'Backspace') && selection && selection.length){
        // Avoid deleting while editing text input
        if(document.activeElement && document.activeElement.tagName === 'INPUT') return;
        e.preventDefault();
        dispatch({ type: 'DELETE_ITEMS', ids: selection });
      }
      if((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='z'){
        if(e.shiftKey) dispatch({ type: ActionTypes.REDO });
        else dispatch({ type: ActionTypes.UNDO });
      }
    }
    window.addEventListener('keydown', onKey);
    return ()=> window.removeEventListener('keydown', onKey);
  }, [preview, paddedRange, createDrag, selection]);

  if (!paddedRange) return <div role="status">No data</div>;

  return (
    <div className="tl-root">
      <div className="tl-controls">
        <label>
          Zoom (relative):{' '}
          <input
            type="range"
            min="0.5"
            max="60"
            step="0.5"
            value={zoomDaysPer100Px}
            onChange={e => dispatch({ type: ActionTypes.SET_ZOOM, value: parseFloat(e.target.value) })}
          />
        </label>
  <span>{(BASE_ZOOM_DAYS_PER_100PX / zoomDaysPer100Px).toFixed(2)}x</span>
        <label style={{display:'flex',alignItems:'center',gap:4}}>
          <input type="checkbox" checked={autoReflow} onChange={e=>dispatch({ type: ActionTypes.SET_AUTO_REFLOW, value: e.target.checked })} /> Auto reflow
        </label>
        <button onClick={()=>dispatch({ type: ActionTypes.UNDO })} disabled={!state.past?.length}>Undo</button>
        <button onClick={()=>dispatch({ type: ActionTypes.REDO })} disabled={!state.future?.length}>Redo</button>
      </div>
      <div className="tl-container" ref={containerRef} role="grid" aria-label="Project timeline" aria-live="polite">
  <Ruler start={paddedRange.start} end={paddedRange.end} pxPerDay={pxPerDay} viewport={viewportWidth} scrollLeft={scrollLeft} />
  <div className="tl-lanes" ref={lanesContainerRef} style={{ height: laneOffsets.length ? laneHeights.current.reduce((a,b)=>a+b,0) : lanes.length*40 }}>
          {lanes.map((lane, i)=>{
            const laneTop = laneOffsets[i] || i*40;
            const isGroupDrag = !!(drag && drag.groupIds && drag.groupIds.length > 1);
            const highlight = isGroupDrag && drag.groupOriginals && drag.groupOriginals.some(o=>o.laneIndex===i);
            return (
            <div key={i} style={{ position:'absolute', top: laneTop, height: laneHeights.current[i] || 40, left:0, right:0 }}
              onMouseDown={e=>{
                if(e.target.closest('.tl-item')) return; // existing item handled separately
                if(!paddedRange) return;
                const container = containerRef.current; if(!container) return;
                const rect = container.getBoundingClientRect();
                const pointerDay = (e.clientX - rect.left + container.scrollLeft) / pxPerDay;
                const dayIndex = Math.max(0, Math.round(pointerDay));
                // Alt+Drag (or right button) initiates marquee regardless of shift
                if(e.altKey || e.button===2){
                  setMarquee({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY });
                  return;
                }
                // Multi-day creation with Shift
                if(e.shiftKey){
                  setCreateDrag({ laneIndex:i, startDayIndex: dayIndex, currentDayIndex: dayIndex });
                  setPreview(null);
                  return;
                }
                // Single-day quick add if not over existing item and not shift
                const laneItems = lanes[i] || [];
                const occupied = laneItems.some(it=> {
                  const s = dayOffset(paddedRange.start, it.start); const e = dayOffset(paddedRange.start, it.end); return dayIndex >= s && dayIndex <= e; });
                if(occupied) return; // prevent create over existing
                const startDate = addDaysDate(paddedRange.start, dayIndex);
                const dateStr = fmt(startDate);
                const newId = Date.now();
                dispatch({ type: ActionTypes.ADD_ITEM, id: newId, start: dateStr, end: dateStr, laneIndex: i, name: 'New item' });
              }}
              onMouseMove={e=>{
                if(!paddedRange) return;
                if(createDrag && createDrag.laneIndex!==i) return; // don't update preview for other lanes while creating
                const container = containerRef.current; if(!container) return;
                const rect = container.getBoundingClientRect();
                const pointerDay = (e.clientX - rect.left + container.scrollLeft) / pxPerDay;
                const dayIndex = Math.max(0, Math.round(pointerDay));
                if(createDrag){
                  // tooltip handled in effect; just update current day index for immediate feedback if desired
                  setCreateDrag(cd => cd ? { ...cd, currentDayIndex: dayIndex } : cd);
                } else {
                  // Skip preview if hovering over existing item
                  const laneItems = lanes[i] || [];
                  const occupied = laneItems.some(it=> { const s=dayOffset(paddedRange.start,it.start); const e=dayOffset(paddedRange.start,it.end); return dayIndex>=s && dayIndex<=e; });
                  if(!occupied) setPreview({ laneIndex: i, dayIndex }); else setPreview(prev => prev && prev.laneIndex===i ? null : prev);
                  // Tooltip single date
                  const dateStr = fmt(addDaysDate(paddedRange.start, dayIndex));
                  setTooltip({ x: e.clientX - rect.left + container.scrollLeft, y: laneTop+2, text: dateStr });
                }
              }}
              onMouseLeave={()=>{
                if(!createDrag) setPreview(prev=> prev && prev.laneIndex===i ? null : prev);
                setTooltip(prev => prev && createDrag ? prev : null);
              }}
            >
              <LaneRow
                lane={lane}
                top={0}
                height={laneHeights.current[i] || 40}
                startDate={paddedRange.start}
                pxPerDay={pxPerDay}
                editingId={editingId}
                draftValue={editDraft}
                drag={drag}
                callbacks={editCallbacks}
                onKey={handleItemKey}
                laneRef={laneRefs.current[i]}
                selection={selection}
              />
              {highlight && <div className="tl-lane highlight" style={{position:'absolute', inset:0, pointerEvents:'none'}} />}
              {createDrag && createDrag.laneIndex===i && (()=>{
                const a = Math.min(createDrag.startDayIndex, createDrag.currentDayIndex);
                const b = Math.max(createDrag.startDayIndex, createDrag.currentDayIndex);
                const left = a * pxPerDay;
                const width = Math.max(4, (b - a + 1) * pxPerDay - 2);
                return <div className="tl-item tl-item-preview" style={{ left, width, pointerEvents:'none' }}>New range</div>;
              })()}
              {!createDrag && preview && preview.laneIndex===i && (()=>{
                  const left = preview.dayIndex * pxPerDay;
                  const width = Math.max(100, pxPerDay - 2);
                  return <div className="tl-item tl-item-preview" style={{ left, width, pointerEvents:'none' }}>Add Tab</div>;
              })()}
            </div>);
          })}
        </div>
        {tooltip && (()=>{
          const container = containerRef.current; if(!container) return null;
          const rect = container.getBoundingClientRect();
          const padding = 8;
          let left = tooltip.x;
          // Clamp horizontally inside content width
          const maxX = container.scrollWidth - padding;
          if(left < padding) left = padding;
          if(left > maxX) left = maxX;
          let top = tooltip.y;
          // If near very top ( < 28px ) drop below instead of above
          const flip = top - rect.top < 28;
          return <div className="tl-tooltip" style={{ left, top, transform: flip ? 'translate(-50%, 4px)' : 'translate(-50%, -100%)' }}>{tooltip.text}</div>;
        })()}
        {marquee && (()=>{
          const container = containerRef.current; if(!container) return null;
          const rect = container.getBoundingClientRect();
          const x = Math.min(marquee.x1, marquee.x2) - rect.left + container.scrollLeft;
          const y = Math.min(marquee.y1, marquee.y2) - rect.top;
          const w = Math.abs(marquee.x2 - marquee.x1);
          const h = Math.abs(marquee.y2 - marquee.y1);
          return <div className="tl-marquee" style={{ left:x, top:y, width:w, height:h }} />;
        })()}
        <div className="tl-sr-only" aria-live="assertive" aria-atomic="true">
          {editingId ? `Editing ${editDraft}` : ''}
        </div>
      </div>
    </div>
  );
}
