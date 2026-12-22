import { useEffect, useState } from 'react'

// Mode clair ou sombre, mémorisé dans le navigateur. Au premier passage, on suit le système.
const CLE = 'konfirm.theme'

export function themeInitialSombre(): boolean {
  try {
    const memo = localStorage.getItem(CLE)
    if (memo === 'sombre') return true
    if (memo === 'clair') return false
  } catch {
    // stockage indisponible (navigation privée) : on suit le système
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function useTheme() {
  const [sombre, setSombre] = useState(themeInitialSombre)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', sombre)
    try {
      localStorage.setItem(CLE, sombre ? 'sombre' : 'clair')
    } catch {
      // rien à faire
    }
  }, [sombre])
  return { sombre, setSombre }
}
