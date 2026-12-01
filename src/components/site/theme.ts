/** Theme constants shared by the server layout and the client ThemeToggle. */

export const THEME_STORAGE_KEY = 'theme'

/** Browser-chrome colours; must match --paper in styles.css for each theme. */
export const THEME_COLORS = { light: '#f8f9fa', dark: '#1e1e24' } as const

/**
 * Applies a theme to <html> and repaints every theme-color meta so mobile browser
 * chrome follows an explicit choice rather than only the OS preference.
 */
export function applyTheme(theme: 'light' | 'dark', colors: typeof THEME_COLORS): void {
  document.documentElement.dataset.theme = theme
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute('content', colors[theme]))
}

/**
 * Inline, render-blocking script that applies a stored theme before first paint.
 * It mirrors applyTheme and runs again on DOMContentLoaded because the theme-color
 * metas may be parsed after it. Built only from compile-time constants.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t!=='light'&&t!=='dark')return;var c=t==='dark'?'${THEME_COLORS.dark}':'${THEME_COLORS.light}';var a=function(){document.documentElement.dataset.theme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c)})};a();document.addEventListener('DOMContentLoaded',a)}catch(e){}})()`
