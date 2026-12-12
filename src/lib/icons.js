// 控件保留可访问名称，图形只承担视觉提示。
const paths = {
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z",
  spark: "M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9Zm8-2v6m-3-3h6",
  edit: "m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1Zm10-10 4 4",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  close: "M5 5l14 14M5 19 19 5",
  check: "m4 12 5 5L20 6",
  grip: "M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2",
  plus: "M5 12h14M12 5v14",
  arrowRight: "M3 12h17m-7-7 7 7-7 7",
  arrowLeft: "M21 12H4m7-7-7 7 7 7",
  external: "M6 18 18 6M7 6h11v11",
  up: "m5 15 7-7 7 7",
  down: "m5 9 7 7 7-7",
  refresh: "M20 5v5h-5m5 0a8.3 8.3 0 0 0-15-3M4 19v-5h5m-5 0a8.3 8.3 0 0 0 15 3",
  undo: "M9 4 3 10l6 6m-6-6h11a6 6 0 0 1 6 6v3",
  upload: "M12 16V3m-6 6 6-6 6 6M4 15v5h16v-5",
  alert: "M12 3 2 20h20ZM12 9v4m0 3v.2",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3.5 2",
  book: "M12 6q-4-3-10-1v14q6-2 10 1 4-3 10-1V5q-6-2-10 1Zm0 0v14",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  image: "M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 6M11 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  save: "M3 3h14l4 4v14H3ZM8 3v6h8V3M7 21v-8h10v8",
  link: "M10 14l4-4m-2-3 2-2a4 4 0 1 1 6 6l-3 3a4 4 0 0 1-6 0m2-4a4 4 0 0 0-6 0l-3 3a4 4 0 1 0 6 6l2-2",
  menu: "M3 6h18M3 12h18M3 18h18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  logout: "M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
  branch: "M6 3v12m0 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6Zm0 0q12 0 12-6m0 0a3 3 0 1 0 0-6 3 3 0 1 0 0 6Z",
  star: "m12 2 3.1 6.45 7.1 1-5.15 5 1.25 7-6.3-3.4-6.3 3.4 1.25-7-5.15-5 7.1-1Z"
};

export function icon(name) {
  const stroke = name === "grip" || name === "more" ? 3 : 1.75;
  return `<svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${paths[name]}"/></svg>`;
}
