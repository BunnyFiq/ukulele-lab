const wrap = (s) => `<svg class="perc-icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s}</svg>`;
export const ICONS = {
  shaker: wrap('<rect x="8" y="17" width="32" height="14" rx="7" transform="rotate(-25 24 24)"/><path d="M10 11l-4-3M16 7l-2-4M38 37l4 3M32 41l2 4"/>'),
  tambourine: wrap('<circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="10"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6" stroke-width="5"/>'),
  clap: wrap('<path d="M14 40c-5-6-6-12-2-15l11-11c2-2 5 1 3 3l-5 6 11-9c2-2 5 1 3 3l-8 9 8-6c3-2 5 1 3 3L26 38c-4 4-8 5-12 2z"/><path d="M10 14L6 10M17 9l-2-5"/>'),
  woodblock: wrap('<path d="M6 22l8-7h28l-8 7zM6 22v12h28V22M34 34l8-7V15"/><path d="M11 28h18"/>'),
  kick: wrap('<circle cx="24" cy="23" r="16"/><circle cx="24" cy="23" r="5"/><path d="M12 36l-4 7M36 36l4 7"/>'),
  snare: wrap('<ellipse cx="24" cy="17" rx="17" ry="7"/><path d="M7 17v13c0 4 8 7 17 7s17-3 17-7V17M14 24v11M24 25v12M34 24v11"/>'),
  hihat: wrap('<path d="M6 19c10-6 26-6 36 0zM6 24c10 6 26 6 36 0zM24 8v36M16 44h16"/>'),
  triangle: wrap('<path d="M31 37H8L24 10l14 24"/><path d="M42 12L32 24M24 10V4"/>'),
};
