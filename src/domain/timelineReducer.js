import { fmt, parseDate, addDaysStr, MS_DAY } from '../utils/date.js';
import { MIN_ITEM_DAYS } from './types.js';
import { assignLanes } from '../assignLanes.js';

/** Action enum for timeline interactions */
export const ActionTypes = Object.freeze({
  SET_ITEMS:'SET_ITEMS',
  ADD_ITEM:'ADD_ITEM',
  SET_SELECTION:'SET_SELECTION',
  TOGGLE_SELECT:'TOGGLE_SELECT',
  CLEAR_SELECTION:'CLEAR_SELECTION',
  START_EDIT:'START_EDIT',
  COMMIT_EDIT:'COMMIT_EDIT',
  CANCEL_EDIT:'CANCEL_EDIT',
  START_DRAG:'START_DRAG',
  UPDATE_DRAG:'UPDATE_DRAG',
  END_DRAG:'END_DRAG',
  SET_ZOOM:'SET_ZOOM',
  UNDO:'UNDO',
  REDO:'REDO',
  SET_AUTO_REFLOW:'SET_AUTO_REFLOW'
});

/** Create initial timeline state */
export function initialState(items){
  // If items lack laneIndex, compute lane packing then annotate.
  let needLane = items.some(it => it.laneIndex == null);
  let withLane = items;
  if(needLane){
    const lanes = assignLanes(items);
    // Map id -> lane index
    const laneLookup = new Map();
    lanes.forEach((lane, i) => lane.forEach(it => laneLookup.set(it.id, i)));
    withLane = items.map(it => ({ ...it, laneIndex: laneLookup.get(it.id) }));
  }
  return { 
    items: withLane, 
    editingId:null, 
    editDraft:'', 
  drag:null, 
  // Start at minimum zoom (farthest out): higher daysPer100Px => fewer pixels per day => more overview
  zoomDaysPer100Px:.5,
    autoReflow:false,
    selection:[],
    past:[],
    future:[]
  };
}

function adjustBounds(start, end){
  const s = parseDate(start); const e = parseDate(end);
  if ((e - s)/MS_DAY < (MIN_ITEM_DAYS-1)) {
    // ensure at least 1 day inclusive
    return { start: fmt(s), end: fmt(new Date(s.getTime() + (MIN_ITEM_DAYS-1)*MS_DAY)) };
  }
  return { start: fmt(s), end: fmt(e) };
}

function snapshot(state){
  // store only items & zoom & label options for now
  return {
    items: state.items.map(it=>({...it})),
  zoomDaysPer100Px: state.zoomDaysPer100Px
  };
}

function applyReflow(state){
  if(!state.autoReflow) return state;
  const lanes = assignLanes(state.items);
  const laneLookup = new Map();
  lanes.forEach((lane,i)=> lane.forEach(it=> laneLookup.set(it.id,i)));
  return { ...state, items: state.items.map(it=> ({...it, laneIndex: laneLookup.get(it.id)})) };
}

const HISTORY_LIMIT = 100;
function pushHistory(state){
  const past = [...state.past, snapshot(state)];
  while(past.length > HISTORY_LIMIT) past.shift();
  return past;
}

/** Pure reducer controlling timeline state transitions */
export function timelineReducer(state, action){
  switch(action.type){
    case ActionTypes.SET_ITEMS:
      return { ...state, items: action.items };
    case ActionTypes.SET_SELECTION:
      return { ...state, selection: [...action.ids] };
    case ActionTypes.TOGGLE_SELECT: {
      const exists = state.selection.includes(action.id);
      return { ...state, selection: exists ? state.selection.filter(i=>i!==action.id) : [...state.selection, action.id] };
    }
    case ActionTypes.CLEAR_SELECTION:
      return { ...state, selection: [] };
    case ActionTypes.UNDO: {
      if(!state.past.length) return state;
      const prev = state.past[state.past.length-1];
      const past = state.past.slice(0,-1);
      const future = [ snapshot(state), ...state.future ];
      return { ...state, ...prev, past, future };
    }
    case ActionTypes.REDO: {
      if(!state.future.length) return state;
      const next = state.future[0];
      const future = state.future.slice(1);
      const past = [ ...state.past, snapshot(state) ];
      return { ...state, ...next, past, future };
    }
    case ActionTypes.SET_AUTO_REFLOW:
      return { ...state, autoReflow: action.value };
    case 'DELETE_ITEMS': {
      if(!action.ids || !action.ids.length) return state;
      const remaining = state.items.filter(it=> !action.ids.includes(it.id));
      const deleted = { ...state, past:pushHistory(state), future:[], items: remaining, selection: state.selection.filter(id=> !action.ids.includes(id)) };
      return applyReflow(deleted);
    }
    case ActionTypes.ADD_ITEM: {
      const newItem = {
        id: action.id,
        start: action.start,
        end: action.end,
        name: action.name || 'New item',
        laneIndex: action.laneIndex || 0
      };
      const added = { ...state, past:pushHistory(state), future:[], items: [...state.items, newItem], editingId: newItem.id, editDraft: newItem.name };
      return applyReflow(added);
    }
    case ActionTypes.SET_ZOOM:
      return { ...state, zoomDaysPer100Px: action.value };
    case ActionTypes.START_EDIT:
      return { ...state, editingId: action.id, editDraft: action.name };
    case ActionTypes.COMMIT_EDIT:
      return applyReflow({ ...state, past:pushHistory(state), future:[], items: state.items.map(it => it.id===state.editingId ? { ...it, name: state.editDraft }: it), editingId:null, editDraft:'' });
    case ActionTypes.START_DRAG:
      // Store extra metadata for absolute drag computations (indices & duration) if provided
      return { ...state, drag: { 
        id: action.id, 
        type: action.dragType, 
        origStart: action.start, 
        origEnd: action.end, 
        originX: action.originX,
        baseStartDate: action.baseStartDate, // Date object representing paddedRange.start (for absolute mapping)
        origDurationDays: action.origDurationDays, // inclusive length
        anchorOffsetDays: action.anchorOffsetDays, // pointer offset within item when drag started (for move)
        origLane: action.origLane,
        groupIds: action.groupIds || null, // if group drag
        groupOriginals: action.groupOriginals || null
      } };
    case ActionTypes.UPDATE_DRAG: {
      if(!state.drag) return state;
      const { id, type, origStart, origEnd, groupIds, groupOriginals } = state.drag;
      const hasAbsolute = action.nextStart && action.nextEnd;
      let primaryDeltaDays = 0;
      if(hasAbsolute){
        // compute delta vs original start for group propagation
        primaryDeltaDays = (parseDate(action.nextStart) - parseDate(origStart))/MS_DAY;
      } else if(action.dayDelta){
        primaryDeltaDays = action.dayDelta;
      }
      const laneShift = hasAbsolute && typeof action.nextLane==='number' ? (action.nextLane - state.drag.origLane) : 0;
      const items = state.items.map(it => {
        // Group handling
        if(groupIds && groupIds.includes(it.id)){
          const original = groupOriginals.find(o=>o.id===it.id);
          if(!original) return it;
          let start = original.start; let end = original.end;
          if(type==='move'){
            // shift both start & end by primaryDeltaDays
            start = addDaysStr(original.start, primaryDeltaDays);
            end = addDaysStr(original.end, primaryDeltaDays);
          }
          const adj = adjustBounds(start,end);
          let updated = { ...it, start: adj.start, end: adj.end };
            if(laneShift !== 0 && it.id !== id){
              // propagate lane shift only if moving entire group and not primary item resizing
              updated.laneIndex = (original.laneIndex ?? it.laneIndex) + laneShift;
            }
          if(it.id === id && typeof action.nextLane==='number'){
            updated.laneIndex = action.nextLane;
          }
          return updated;
        }
        if(it.id !== id) return it;
        let start = origStart; let end = origEnd;
        if(hasAbsolute){
          start = action.nextStart; end = action.nextEnd;
        } else {
          const dayDelta = action.dayDelta || 0;
          if(type==='move'){
            start = addDaysStr(origStart, dayDelta);
            end = addDaysStr(origEnd, dayDelta);
          } else if(type==='resize-start'){
            start = addDaysStr(origStart, dayDelta);
          } else if(type==='resize-end'){
            end = addDaysStr(origEnd, dayDelta);
          }
        }
        const adj = adjustBounds(start,end);
        let updated = { ...it, start: adj.start, end: adj.end };
        if(hasAbsolute && typeof action.nextLane === 'number'){
          updated.laneIndex = action.nextLane;
        }
        return updated;
      });
      return { ...state, items };
    }
    case ActionTypes.END_DRAG:
      if(!state.drag) return state;
      const ended = { ...state, past:pushHistory(state), future:[], drag:null };
      return applyReflow(ended);
    default:
      return state;
  }
}
