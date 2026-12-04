const paths = {
  journal:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 3v18m3-13h5m-5 4h4"/>',
  habits:'<path d="M4 6l1.5 1.5L8 4m3 2h9M4 13l1.5 1.5L8 11m3 2h9M4 19h4m3 0h9"/>',
  sync:'<path d="M20 8a8 8 0 0 0-13-3L4 8m0-5v5h5m-5 8a8 8 0 0 0 13 3l3-3m0 5v-5h-5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', check:'<path d="m5 12 4 4 10-10"/>',
  left:'<path d="m15 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  book:'<path d="M3 5q5-2 9 1 4-3 9-1v13q-5-2-9 1-4-3-9-1zM12 6v13"/>',
  water:'<path d="M12 3c-1 3-7 8-7 12a7 7 0 0 0 14 0c0-4-6-9-7-12z"/>',
  leaf:'<path d="M4 20C3 9 8 4 20 4c0 11-6 16-13 13m-3 3L15 9"/>',
  pause:'<path d="M8 5v14m8-14v14"/>', pen:'<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 11h18"/>'
};
function icon(name) { return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>'; }
