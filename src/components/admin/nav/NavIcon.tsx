import type { AreaId } from './areas'

/** One drawing per area, in one line weight, on a 24 by 24 grid. */
const PATHS: Record<AreaId | 'home' | 'leave', string> = {
  // The logo's gate: home.
  home: 'M4 21V11.5C4 8.5 5.5 7.5 7 6.5L12 3l5 3.5c1.5 1 3 2 3 5V21M9 21v-7.5c0-1.2.6-1.8 1.2-2.2L12 10l1.8 1.3c.6.4 1.2 1 1.2 2.2V21M2.5 21h19',
  articles: 'M6 3h8.5L19 7.5V21H6ZM14 3v5h5M9 12.5h7M9 16.5h7',
  review: 'M4 5h16v11.5h-8L7.5 20v-3.5H4ZM8.5 10.8l2.4 2.3 4.6-4.6',
  terms:
    'M5 4h12.5A1.5 1.5 0 0 1 19 5.5V20H6.5A1.5 1.5 0 0 1 5 18.5ZM5 18.5A1.5 1.5 0 0 1 6.5 17H19M9 8h6M12 8v5.5',
  dossiers: 'M3 6.5h6.5l2 2.5H21v10.5H3ZM3 12.5h18',
  tree: 'M12 3v5M5 16v-4h14v4M12 8v8M3 16h4v4.5H3ZM10 16h4v4.5h-4ZM17 16h4v4.5h-4Z',
  library: 'M4 4h4v16H4ZM8 7h4v13H8ZM13 6.5l3.8-1 3.7 13.8-3.8 1Z',
  site: 'M3 4.5h18v15H3ZM3 9h18M7 13h4M7 16h8',
  accounts:
    'M9 11.5a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4ZM2.5 20c.3-3.6 3-5.5 6.5-5.5s6.2 1.9 6.5 5.5M15.5 4.5a3.7 3.7 0 0 1 0 6.8M18 15c2 .8 3.3 2.5 3.5 5',
  leave: 'M10 4H4.5v16H10M9 12h11M16.5 8l4 4-4 4',
}

export const NavIcon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="mk-nav__icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)
