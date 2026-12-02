import type { ReactElement } from 'react';

const paths: Record<string, string> = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 5h2m4 0h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
  camera: '<path d="M8 5 9.5 3h5L16 5h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  news: '<rect x="4" y="3" width="17" height="18" rx="2"/><path d="M4 7H2v12a2 2 0 0 0 2 2M8 7h9M8 11h4v4H8zM15 11h2m-2 4h2m-9 3h9"/>',
  question: '<path d="M7 20 3 21l1-5a9 9 0 1 1 3 4Z"/><path d="M9.5 8a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1-1.5 2m0 4h.01"/>',
  settings: '<path d="m10 3-.7 2-2 .9L5 5.5 3 9l1.8 1.5v3L3 15l2 3.5 2.3-.4 2 .9.7 2h4l.7-2 2-.9 2.3.4 2-3.5-1.8-1.5v-3L21 9l-2-3.5-2.3.4-2-.9-.7-2z"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  external: '<path d="M14 3h7v7m0-7L10 14m-1-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  spark: '<path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6zM20 2v4m-2-2h4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  logout: '<path d="M10 4H5v16h5m-1-8h12m-4-4 4 4-4 4"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 2M5 16a8 8 0 0 0 13 2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="m7 4 14 8-14 8z"/>',
  edit: '<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  message: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  send: '<path d="m21 3-7 18-4-7-7-4zM10 14 21 3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  leaf: '<path d="M5 19c-5-7 2-16 16-16 0 14-9 21-16 16Zm0 0L16 8"/>',
  github: '<path d="M9 19c-4 1-4-2-6-2m12 5v-4c0-1 .3-2 1-2 3-.4 5-2 5-5a5 5 0 0 0-1-3c.4-1 .4-3-.1-4-2 0-3 1-4 1a14 14 0 0 0-8 0C7 4 6 3 4 4c-.5 1-.5 3 0 4a5 5 0 0 0-1 3c0 3 2 5 5 5 1 0 1 1 1 2v4"/>',
};

const directional = ['arrow', 'chevron', 'logout'];

/** A small line icon. The paths are fixed strings in this file, never user text. */
export function Icon({ name, className = '' }: { name: string; className?: string }): ReactElement {
  return (
    <svg className={`icon ${directional.includes(name) ? 'icon-directional ' : ''}${className}`} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: paths[name] ?? paths.grid! }} />
  );
}
