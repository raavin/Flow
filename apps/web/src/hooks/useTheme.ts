import { useEffect, useState } from 'react'

import { DEFAULT_THEME, THEMES, isTheme, type Theme } from '@/lib/themes'
export { THEMES, THEME_LABELS } from '@/lib/themes'

function initialTheme(): Theme {
  // Reuse the pre-paint theme, including an in-memory choice when storage fails.
  const applied = document.documentElement.getAttribute('data-theme')
  if (isTheme(applied)) return applied
  try {
    const saved = localStorage.getItem('superapp-theme')
    if (isTheme(saved)) return saved
  } catch {
    // Browser storage is optional.
  }
  return DEFAULT_THEME
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme==='mono-dark'?'#121212':'#f5f5f5')
    try {
      localStorage.setItem('superapp-theme', theme)
    } catch {
      // Keep theme switching usable when persistence is unavailable.
    }
  }, [theme])

  function cycleTheme() {
    setTheme((current) => THEMES[(THEMES.indexOf(current) + 1) % THEMES.length])
  }

  return { theme, setTheme, cycleTheme }
}
