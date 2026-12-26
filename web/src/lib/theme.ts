export type Theme = 'system' | 'light' | 'dark';

export function getTheme() {
  return (document.documentElement.dataset.theme ?? 'system') as Theme;
}

/** Changes the theme now and remembers it. index.html reads it on the next visit. */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('theme', theme);
}
