// Nét biểu tượng theo Lucide (ISC). Dựng bằng createElementNS nên không cần innerHTML.
const P = {
  clip: 'M20.5 11.5 12 20a5.3 5.3 0 0 1-7.5-7.5L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a1.8 1.8 0 0 1-2.5-2.5L14.5 7.5', file: 'M14 2H6v20h12V6zM14 2v4h4M9 13h6M9 17h6',
  chat: 'M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12zM10.4 9.6a2.6 2.6 0 0 1 5 .9c0 1.7-2.4 2-2.4 3.4M13 16.6v.01',
  close: 'M18 6 6 18M6 6l12 12', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5',
  send: 'M12 19V5M5 12l7-7 7 7', stop: 'M7 7h10v10H7z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', check: 'M20 6 9 17l-5-5',
  up: 'M7 10v11H3V10zM7 10l4-7a2.5 2.5 0 0 1 2.5 3L13 9h6a2 2 0 0 1 2 2.4l-1.5 8A2 2 0 0 1 17.5 21H7',
  arrow: 'M5 12h14M13 6l6 6-6 6', point: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM12 8v4M12 16v.01', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8v.01',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2', retry: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', P[name]); s.append(p); return s;
}
