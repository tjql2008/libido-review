/* 利比多题目斩 · 线性图标集（内联 SVG，无外部依赖） */
(function () {
  'use strict';
  var S = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var F = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">';
  var E = '</svg>';

  var ICONS = {
    home: S + '<path d="M3.5 10.6 12 3.8l8.5 6.8v9a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2z"/><path d="M9.2 20.8v-6.2h5.6v6.2"/>' + E,
    layers: S + '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>' + E,
    refresh: S + '<path d="M20 11a8 8 0 0 0-14.4-4.3L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.4 4.3L21 15"/><path d="M21 20v-5h-5"/>' + E,
    book: S + '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20"/><path d="M8 7.5h8M8 11h6"/>' + E,
    chart: S + '<path d="M3 20h18"/><path d="M7 16v-5"/><path d="M12 16V6"/><path d="M17 16v-8"/>' + E,
    flame: S + '<path d="M12 22c4 0 7-2.7 7-6.7 0-2.7-1.6-4.7-3.3-6.4-.9-.9-1.9-1.3-2.1-2.9-2.3 1.3-3.4 3.1-3.4 4.9 0 .6.1 1.2.3 1.7-1.1-.6-1.8-1.4-2.5-2.5C7 12.2 5 14 5 15.8 5 19.5 8 22 12 22Z"/>' + E,
    settings: S + '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>' + E,
    search: S + '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>' + E,
    star: S + '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.2-4.1 5.8-.8L12 3.6Z"/>' + E,
    'star-filled': F + '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.2-4.1 5.8-.8L12 3.6Z"/>' + E,
    'arrow-right': S + '<path d="M5 12h14M13 6l6 6-6 6"/>' + E,
    'arrow-left': S + '<path d="M19 12H5M11 6l-6 6 6 6"/>' + E,
    'chevron-right': S + '<path d="m9 5 7 7-7 7"/>' + E,
    'chevron-down': S + '<path d="m6 9 6 6 6-6"/>' + E,
    'chevron-up': S + '<path d="m6 15 6-6 6 6"/>' + E,
    'chevron-left': S + '<path d="m15 5-7 7 7 7"/>' + E,
    check: S + '<path d="m4.5 12.5 5 5 10-11"/>' + E,
    x: S + '<path d="M6 6l12 12M18 6 6 18"/>' + E,
    play: F + '<path d="M7 4.8v14.4L19 12 7 4.8Z"/>' + E,
    clock: S + '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.5V12l3 1.8"/>' + E,
    target: S + '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>' + E,
    calendar: S + '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17"/><path d="M8 3v4M16 3v4"/>' + E,
    'calendar-check': S + '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17"/><path d="M8 3v4M16 3v4"/><path d="m8.5 15 2.4 2.4 4.6-5"/>' + E,
    info: S + '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.8h.01"/>' + E,
    lightbulb: S + '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1.3-1.3 2-2.9 2-4.5a6.5 6.5 0 0 0-13 0c0 1.6.7 3.2 2 4.5.8.8 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 21h4"/>' + E,
    upload: S + '<path d="M12 16V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15"/>' + E,
    download: S + '<path d="M12 4v12"/><path d="m7.5 11.5 4.5 4.5 4.5-4.5"/><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15"/>' + E,
    trash: S + '<path d="M4.5 7h15"/><path d="M9 7V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8V7"/><path d="M6.5 7 7.4 19a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7"/><path d="M10 11v5.5M14 11v5.5"/>' + E,
    install: S + '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M12 7v6"/><path d="m9.5 10.5 2.5 2.5 2.5-2.5"/><path d="M10.5 18h3"/>' + E,
    sparkles: S + '<path d="m12 3.5 1.8 4.8 4.8 1.8-4.8 1.8L12 16.7l-1.8-4.8-4.8-1.8 4.8-1.8L12 3.5Z"/><path d="m19 15 .7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7L19 15Z"/>' + E,
    trophy: S + '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 5.5H4.5v1.8A3.7 3.7 0 0 0 8.2 11"/><path d="M16 5.5h3.5v1.8A3.7 3.7 0 0 1 15.8 11"/><path d="M12 13v4"/><path d="M8.5 20h7"/><path d="M9.5 17h5v3h-5z"/>' + E,
    lock: S + '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>' + E,
    shield: S + '<path d="M12 3 4.8 5.8v5.7c0 4.4 3 7.6 7.2 9.5 4.2-1.9 7.2-5.1 7.2-9.5V5.8L12 3Z"/><path d="m9 12 2.1 2.1 4.1-4.1"/>' + E,
    bookmark: S + '<path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4.2-7 4.2v-16a1 1 0 0 1 1-1Z"/>' + E,
    shuffle: S + '<path d="M3 7h3.2c4.5 0 5.8 10 10.3 10H21"/><path d="M3 17h3.2c1.5 0 2.7-1.1 3.7-2.5"/><path d="M13.9 9.5C15 8.1 16.3 7 17.5 7H21"/><path d="m18 4 3 3-3 3"/><path d="m18 14 3 3-3 3"/>' + E,
    rotate: S + '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>' + E,
    user: S + '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>' + E,
    moon: S + '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>' + E,
    sun: S + '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>' + E,
    share: S + '<path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>' + E,
    'check-circle': F + '<path d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm4.7 7-5.6 5.8a1 1 0 0 1-1.4 0l-2.5-2.5a1 1 0 1 1 1.4-1.4l1.8 1.8 4.9-5.1a1 1 0 0 1 1.4 1.4Z"/>' + E,
    'x-circle': F + '<path d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm3.2 11.8a1 1 0 0 1-1.4 1.4L12 13.9l-1.8 1.8a1 1 0 0 1-1.4-1.4l1.8-1.8-1.8-1.8a1 1 0 1 1 1.4-1.4L12 11.1l1.8-1.8a1 1 0 0 1 1.4 1.4L13.4 12.5l1.8 1.8Z"/>' + E
  };

  window.ZHIYUE_ICONS = ICONS;
})();
