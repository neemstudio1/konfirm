// Petits messages de confirmation en bas à droite (« Client débloqué »…), comme le prototype.
import { Check } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

type Toast = { id: number; texte: string }
const Contexte = createContext<(texte: string) => void>(() => undefined)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const toast = useCallback((texte: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, texte }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }, [])
  const valeur = useMemo(() => toast, [toast])
  return (
    <Contexte.Provider value={valeur}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-20 right-5 z-50 flex flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2 rounded-xl bg-[#0A1222] px-4 py-3 text-[13px] text-white shadow-2xl"
          >
            <Check size={15} className="text-[#5FD3A3]" />
            {t.texte}
          </div>
        ))}
      </div>
    </Contexte.Provider>
  )
}

export const useToast = () => useContext(Contexte)
