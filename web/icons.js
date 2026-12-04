const paths = {
  home:'<path d="m3 10 9-7 9 7v10H3z"/><path class="home-door" d="M12 20v-5"/>',
  chart:'<path d="M4 4v16h16M8 16v-4m5 4V7m5 9v-6"/>',
  settings:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
  journal:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 3v18m3-13h5m-5 4h4"/>',
  habits:'<path d="M4 6l1.5 1.5L8 4m3 2h9M4 13l1.5 1.5L8 11m3 2h9M4 19h4m3 0h9"/>',
  sync:'<path d="M20 8a8 8 0 0 0-13-3L4 8m0-5v5h5m-5 8a8 8 0 0 0 13 3l3-3m0 5v-5h-5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4 10-10"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  book:'<path d="M3 5q5-2 9 1 4-3 9-1v13q-5-2-9 1-4-3-9-1zM12 6v13"/>',
  water:'<path d="M12 3c-1 3-7 8-7 12a7 7 0 0 0 14 0c0-4-6-9-7-12z"/>',
  leaf:'<path d="M4 20C3 9 8 4 20 4c0 11-6 16-13 13m-3 3L15 9"/>',
  utensils:'<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v6m0 2v10M19 3c-3 1-5 5-5 10h5m0-10v18"/>',
  fitness:'<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  meditate:'<circle cx="12" cy="6" r="2.2"/><path d="M5 19c1.5-3.2 4.1-4.8 7-4.8s5.5 1.6 7 4.8M8.5 13.5c1-1.6 2.1-2.5 3.5-2.5s2.5.9 3.5 2.5"/>',
  study:'<path d="m2 9 10-4 10 4-10 4-10-4z"/><path d="M6 11v5c0 1.8 2.7 3 6 3s6-1.2 6-3v-5"/>',
  moon:'<path d="M20 14.5A7.5 7.5 0 1 1 9.5 4a6 6 0 0 0 10.5 10.5z"/>',
  spark:'<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
  pause:'<path d="M8 5v14m8-14v14"/>',
  pen:'<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 11h18"/>',
  widget:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
  flame:'<path fill="#ff9b57" stroke="none" d="M13.4 1.4c1.1 4.5 5.3 5.9 5 10.3 1.1-.7 1.7-1.9 1.8-3.1 2.1 2.6 2.6 6.1 1 9.2-1.6 3.2-5.2 5.1-9.1 5.1-5.5 0-9.4-3.5-9.4-8.5 0-3.4 2-6.1 5-8.4-.5 2.5-.1 4 1.3 5.2 0-3.5 3.5-5.3 4.4-9.8Z"/><path fill="#ffe396" stroke="none" d="M13.2 12.2c.6 2.3 3.5 3.8 3.5 6.1 0 2.1-1.8 3.8-4.3 3.8-2.6 0-4.5-1.6-4.5-3.9 0-1.5.7-2.7 2-3.8-.1 1.4.3 2.1 1 2.5.1-1.7 1.5-2.9 2.3-4.7Z"/>'
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.spark) + '</svg>';
}
