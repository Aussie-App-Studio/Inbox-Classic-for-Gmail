const SVG_NS = 'http://www.w3.org/2000/svg';

function buildSvg(
  paths: string[],
  attrs: Record<string, string> = { fill: 'currentColor' },
  size = 20,
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries(attrs)) {
    svg.setAttribute(k, v);
  }
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

/** Classic Google Inbox sweep icon: check mark trailed by three stepped dashes */
export function createSweepIcon(size = 20): SVGSVGElement {
  return buildSvg(
    ['M2.4 12.9l3.7 3.1 9.2-8.6', 'M17.6 10h3.6M14.4 13.1h3.6M11 16.2h3.6'],
    {
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    size,
  );
}

/** Solid trash can icon */
export function createTrashIcon(size = 18): SVGSVGElement {
  return buildSvg(
    ['M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z'],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Google Inbox Push-Pin icon */
export function createPinIcon(size = 18): SVGSVGElement {
  return buildSvg(
    ['M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z'],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Google Inbox Snoozed clock icon */
export function createSnoozedIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Google Inbox Done check mark */
export function createDoneIcon(size = 20): SVGSVGElement {
  return buildSvg(['M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z'], { fill: 'currentColor' }, size);
}

/** Vertical 3-dot More icon */
export function createMoreVertIcon(size = 18): SVGSVGElement {
  return buildSvg(
    [
      'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Travel airplane icon */
export function createTravelIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Finance bank/money icon */
export function createFinanceIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Compose FAB Plus (+) icon */
export function createPlusIcon(size = 24): SVGSVGElement {
  return buildSvg(['M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z'], { fill: 'currentColor' }, size);
}

/** Compose pencil icon (shown when hovering Compose FAB) */
export function createComposeIcon(size = 22): SVGSVGElement {
  return buildSvg(
    [
      'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Google Inbox Reminder finger-string / bell icon */
export function createReminderIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Google Inbox Sidebar Reminders icon */
export function createReminderSidebarIcon(size = 20): SVGSVGElement {
  return createReminderIcon(size);
}

/** Classic Purchases bag icon */
export function createPurchasesIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm6 16H6V8h2v2c0 .55.45 1 1 1s1-.45 1-1V8h4v2c0 .55.45 1 1 1s1-.45 1-1V8h2v12z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Updates info icon */
export function createUpdatesIcon(size = 20): SVGSVGElement {
  return buildSvg(
    ['M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z'],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Promotions tag icon */
export function createPromotionsIcon(size = 20): SVGSVGElement {
  return buildSvg(
    [
      'M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Someday cloud/horizon icon */
export function createSomedayIcon(size = 22): SVGSVGElement {
  return buildSvg(
    [
      'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z',
    ],
    { fill: 'currentColor' },
    size,
  );
}

/** Classic Saved bookmark icon */
export function createSavedIcon(size = 22): SVGSVGElement {
  return buildSvg(['M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z'], { fill: 'currentColor' }, size);
}
