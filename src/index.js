import React from 'react';
import ReactDOM from 'react-dom/client';
import timelineItems from './timelineItems.js';
import Timeline from './components/Timeline.js';

function App() {
  return (
    <div>
      <h2>Airtable Timeline Prototype {'\u2728'}</h2>
      <h3>{timelineItems.length} timeline items</h3>
      <Timeline items={timelineItems} />
      <div className="tl-usage" role="note" aria-label="Usage summary">
        <strong>Quick Usage & Shortcuts</strong>
        <ul>
          <li>
            <b>Navigate / View</b>
            <ul>
              <li>
                <b>Zoom</b>: Ctrl + Mouse Wheel (or range slider)
              </li>
              <li>
                <b>Pan</b>: Scroll horizontally (shift+wheel in some browsers)
              </li>
              <li>
                <b>Auto reflow</b>: Re-pack lanes automatically after edits
              </li>
              <li>
                <b>Tooltip</b>: Hover for date; drag-create shows range + duration
              </li>
            </ul>
          </li>
          <li>
            <b>Create Items</b>
            <ul>
              <li>
                <b>Click empty day</b>: Add 1‑day item
              </li>
              <li>
                <b>Shift + Drag</b> empty lane region: Create multi‑day range
              </li>
              <li>
                <b>Enter</b> while preview square visible: Confirm 1‑day item
              </li>
            </ul>
          </li>
          <li>
            <b>Edit & Manipulate</b>
            <ul>
              <li>
                <b>Drag bar</b>: Move item (or group if multi-selected)
              </li>
              <li>
                <b>Resize</b>: Grab start / end handles
              </li>
              <li>
                <b>Double‑click</b>: Inline rename (Enter save, Esc cancel)
              </li>
              <li>
                <b>Delete / Backspace</b>: Remove selected items
              </li>
              <li>
                <b>Undo / Redo</b>: Ctrl+Z / Ctrl+Shift+Z (Cmd on mac)
              </li>
            </ul>
          </li>
          <li>
            <b>Selection</b>
            <ul>
              <li>
                <b>Click item</b>: Select single
              </li>
              <li>
                <b>Ctrl/Cmd + Click</b>: Toggle item selection
              </li>
              <li>
                <b>Shift + Arrow Left/Right</b>: Extend selection chronologically
              </li>
              <li>
                <b>Alt + Drag</b> in empty space: Marquee select across lanes
              </li>
              <li>
                <b>Group drag</b>: Drag one selected item to move all selected
              </li>
            </ul>
          </li>
          <li>
            <b>Keyboard Item Control</b>
            <ul>
              <li>
                <b>Arrow Left/Right</b>: Move by 1 day
              </li>
              <li>
                <b>Alt + Shift + Arrow Left/Right</b>: Resize start / end
              </li>
              <li>
                <b>Enter</b>: Begin edit (when focused)
              </li>
              <li>
                <b>Esc</b>: Cancel edit / exit input
              </li>
              <li>
                <b>+ / -</b>: Zoom in / out
              </li>
            </ul>
          </li>
        </ul>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
