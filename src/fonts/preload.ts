/**
 * The font files every page paints with, asked for before the styles that name them are read.
 * Not Amiri's bold: headings swap to it a moment later, and preloading it held an article's
 * lead image back by half a second on a slow phone (P5-02).
 */
export const PRELOADED_FONTS = ['/fonts/amiri-400.v1.woff2', '/fonts/noto-sans-arabic.v1.woff2']
