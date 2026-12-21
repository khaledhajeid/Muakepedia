/** Line icons of the article's actions: 20px, 1.5px stroke, round caps, `currentColor`. */
const PATHS = {
  // A quotation mark pair, the sign of citing.
  cite: 'M5 15c0-4 1.5-6.5 4-8M5 15h3.5v3.5H5zM13 15c0-4 1.5-6.5 4-8M13 15h3.5v3.5H13z',
  // A nib over a line: writing a correction.
  suggest: 'M4 20h16M14.5 5.5l3 3L9 17H6v-3z',
  // Three joined nodes: passing it on.
  share:
    'M8.6 10.7l6.8-3.4M8.6 13.3l6.8 3.4M6.5 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  // A small and a large letter on one baseline: the size of the text.
  display: 'M3 18l3.5-9 3.5 9M4.2 15h3.6M11 18l4.5-12 4.5 12M12.6 14h5.8',
  // A sheet coming out of a printer.
  print: 'M7 9V4h10v5M7 17H4.5V9h15v8H17M7 14h10v6H7z',
  // An arrow down into a tray: a file to keep.
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  // A chevron pointing down: a list that opens.
  expand: 'M6 9.5l6 6 6-6',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
