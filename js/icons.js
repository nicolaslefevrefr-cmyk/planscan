// Small drawings for the choice of what to add, and the panel that shows them
import { TYPES, ITEMS } from './model.js';
const G = {
  door: 'M5 21h14M7 21V3h10v18M14 12v1.500', window: 'M4 4h16v16H4zM12 4v16M4 12h16', passage: 'M6 21V8a6 6 0 0 1 12 0v13M3 21h3m12 0h3',
  radiator: 'M4 6h16v11H4zM8 6v11m4-11v11m4-11v11M6 17v3m12-3v3', vent: 'M4 4h16v5H4zM8 4v5m4-5v5m4-5v5M8 13v6m0 0-2-2m2 2 2-2m6-4v6m0 0-2-2m2 2 2-2', ac: 'M3 5h18v7H3zM6 9h12M7 15c0 2-1.500 2-1.500 4M12 15v4m5-4c0 2 1.500 2 1.500 4', fan: 'M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 10c-3-3-1-7 1-7s3 4 1 7m0 2c4-1 7 1 6 3s-4 1-7-1m-3-1c-1 4-4 5-6 4s0-4 4-6',
  heater: 'M4 7h16v10H4zM7 20h10M9 14c-1-2 1-2.500 0-4m3 4c-1-2 1-2.500 0-4m3 4c-1-2 1-2.500 0-4', stove: 'M6 8h12v11H6zM8 19v2m8-2v2M12 8V2M9 11h6v5H9z', appliance: 'M6 3h12v18H6zM6 10h12M9 6v1.500M9 13v3', furniture: 'M4 12V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M2.500 12H6v3h12v-3h3.500v6h-19zM5 18v2m14-2v2', stairs: 'M3 20h4v-4h4v-4h4V8h4V4h2', other: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9'
};
const cell = (k, T) => `<button type="button" data-v="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${G[k]}"/></svg>${T.name}</button>`;
export const palette = () => `<h3>Openings</h3><div class="pal">${Object.entries(TYPES).map(([k, T]) => cell(k, T)).join('')}</div><h3>Elements</h3><div class="pal">${Object.entries(ITEMS).map(([k, T]) => cell(k, T)).join('')}</div>`;
