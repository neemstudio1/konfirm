// Lecture et envoi de données vers l'API, avec l'état de chargement et un message d'erreur clair.
import { useCallback, useEffect, useState } from 'react'
import { ErreurApi, type Options } from './api'
import { useSession } from './session'

export function useDonnees<T>(chemin: string | null, params?: Record<string, string>) {
  const { api, organisation } = useSession()
  const [donnees, setDonnees] = useState<T | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const cle = params ? JSON.stringify(params) : ''
  useEffect(() => {
    if (!chemin) return
    let actif = true
    api<T>(chemin, cle ? { params: JSON.parse(cle) as Record<string, string> } : {})
      .then((d) => {
        if (!actif) return
        setDonnees(d)
        setErreur(null)
      })
      .catch((e: unknown) => {
        if (actif) setErreur(e instanceof ErreurApi ? e.message : 'Chargement impossible.')
      })
    return () => {
      actif = false
    }
  }, [api, chemin, cle, version, organisation?.id])
  const recharger = useCallback(() => setVersion((v) => v + 1), [])
  return { donnees, erreur, recharger }
}

// Envoie une modification ; renvoie vrai si l'API l'a acceptée.
export function useEnvoi() {
  const { api } = useSession()
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const envoyer = useCallback(
    async <T,>(chemin: string, options: Options): Promise<T | null> => {
      setEnCours(true)
      setErreur(null)
      try {
        return await api<T>(chemin, options)
      } catch (e) {
        setErreur(e instanceof ErreurApi ? e.message : 'Envoi impossible.')
        return null
      } finally {
        setEnCours(false)
      }
    },
    [api],
  )
  return { envoyer, enCours, erreur, setErreur }
}

export function MessageErreur({ texte }: { texte: string | null }) {
  if (!texte) return null
  return (
    <p role="alert" className="rounded-xl bg-neg/10 px-3 py-2 text-[13px] text-neg">
      {texte}
    </p>
  )
}

export function Chargement() {
  return <p className="px-1 py-6 text-[13px] text-muted">Chargement…</p>
}

// Montants : entiers en F CFA, affichés « 12 500 F ».
export const francs = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${Math.round(n).toLocaleString('fr-FR')} F`

// Saisie d'un montant : chiffres seulement, entier.
export const versEntier = (s: string) => {
  const n = parseInt(s.replace(/\D/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}
