import type { OutcomeKind, ToolKind } from '../sim/types.ts';

const svg = (body: string, box = 48): string => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${body}</svg>`;
const drops = (xs: number[], c = '#7fd0ea'): string => xs.map((x, i) => `<path d="M${x} ${33 + (i % 2) * 3}l-3 8" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`).join('');
const cloud = (c: string): string => `<path d="M13 30a8 8 0 0 1 1-16 11 11 0 0 1 20-2 9 9 0 0 1 2 18z" fill="${c}"/>`;

export const TOOL_ICON: Record<ToolKind, string> = {
  umbrella: svg('<path d="M5 26a19 19 0 0 1 38 0z" fill="#e4572e"/><path d="M15 26a9 19 0 0 1 18 0z" fill="#fff3dc"/><path d="M24 26v13a4 4 0 0 0 8 0" fill="none" stroke="#33415f" stroke-width="3" stroke-linecap="round"/>'),
  gutter: svg('<path d="M4 20l28-8 12 8-28 9z" fill="#39465e"/><path d="M4 20l28-8M16 29l28-9" stroke="#d98a4b" stroke-width="4" stroke-linecap="round"/><path d="M17 23l13-4m-5-3l6 3-3 5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><path d="M11 34c0 0-4 5-4 7a4 4 0 0 0 8 0c0-2-4-7-4-7z" fill="#5fc3ea"/>'),
  barrel: svg('<path d="M11 11q-4 14 0 29h26q4-15 0-29z" fill="#b87743"/><path d="M9 19h30M9 32h30" stroke="#4a4f5c" stroke-width="3.5"/><ellipse cx="24" cy="11" rx="13" ry="4.5" fill="#5fc3ea"/>'),
  garden: svg('<path d="M6 34h36l-4 9H10z" fill="#8a5a3c"/><path d="M14 34V20m10 14V13m10 21V22" stroke="#5fae57" stroke-width="3"/><circle cx="14" cy="18" r="6" fill="#ff7a8a"/><circle cx="24" cy="10" r="6.5" fill="#ffc94d"/><circle cx="34" cy="20" r="6" fill="#b08cff"/>'),
  awning: svg('<path d="M8 10h32l5 19H3z" fill="#2f9c95"/><path d="M16 10h8v19H12zM32 10h8l5 19H33z" fill="#f6f2e6"/><path d="M8 29v13M40 29v13" stroke="#33415f" stroke-width="3" stroke-linecap="round"/>'),
  fan: svg('<path d="M24 22v18m-8 2h16" stroke="#33415f" stroke-width="4" stroke-linecap="round"/><path d="M24 20q-6-15 4-16 7 4-4 16zM24 20q16-2 14 8-7 5-14-8zM24 20q-9 13-15 5-1-8 15-5z" fill="#f2b134"/><circle cx="24" cy="20" r="3.5" fill="#33415f"/>'),
};

export const OUTCOME_ICON: Record<OutcomeKind, string> = {
  drizzle: svg(cloud('#b9c5da') + drops([18, 30])),
  showers: svg(cloud('#8cc4d1') + drops([14, 22, 30, 38]) + '<path d="M2 18h5M1 24h6" stroke="#8cc4d1" stroke-width="3" stroke-linecap="round"/>'),
  downpour: svg(cloud('#8fa0bf') + drops([13, 20, 27, 34])),
  hail: svg(cloud('#aeb5e6') + '<g fill="#fff"><circle cx="15" cy="37" r="3.4"/><circle cx="25" cy="42" r="3.4"/><circle cx="34" cy="36" r="3.4"/></g>'),
  thunder: svg(cloud('#7c78a6') + '<path d="M26 26l-8 12h6l-3 9 11-13h-6l4-8z" fill="#ffd06b"/>'),
  mother: svg('<path d="M13 9l3-7 5 5 4-6 4 6 5-5 2 8z" fill="#f2b134"/>' + cloud('#6478a8') + drops([13, 20, 27, 34]) + '<circle cx="19" cy="21" r="2.2" fill="#fff"/><circle cx="29" cy="21" r="2.2" fill="#fff"/>'),
};

const stroke = (d: string): string => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`, 24);
export const ICON = {
  drop: svg('<path d="M12 2s-7 8.500-7 13a7 7 0 0 0 14 0c0-4.500-7-13-7-13z" fill="#5fc3ea"/>', 24),
  pause: svg('<path d="M7 5h4v14H7zM14 5h4v14h-4z" fill="currentColor"/>', 24),
  sound: stroke('M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11'),
  mute: stroke('M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5'),
  restart: stroke('M4 4v5h5M4.600 9a8 8 0 1 1-.4 5'),
  home: stroke('M4 11l8-7 8 7v9h-5v-6H9v6H4z'),
  contrast: svg('<circle cx="12" cy="12" r="8.500" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M12 3.500a8.500 8.500 0 0 1 0 17z" fill="currentColor"/>', 24),
  calm: stroke('M3 9c3-3 5 3 9 0s6 3 9 0M3 15c3-3 5 3 9 0s6 3 9 0'),
  rotate: stroke('M20 4v5h-5M19.400 9a8 8 0 1 0 .4 5'),
  arrow: stroke('M4 12h15M13 6l6 6-6 6'),
  star: svg('<path d="M12 2l3 6.800 7.200.7-5.500 4.900 1.700 7.300L12 17.800 5.600 21.700l1.700-7.300L1.800 9.500 9 8.800z" fill="currentColor"/>', 24),
  hand: svg('<path d="M17 4a4 4 0 0 1 8 0v16l12 3q6 2 5 8l-2 9q-1 5-6 5H22q-4 0-6-4L7 28q-2-4 2-5 3-1 5 2l3 4z" fill="#fff3dc" stroke="#1b2338" stroke-width="2.500"/>'),
};
