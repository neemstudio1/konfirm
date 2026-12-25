// Session de l'utilisateur : compte Supabase, organisations, organisation choisie et droits.
// Les droits viennent de l'API (packages/db/droits.py) : l'interface ne fait que cacher ce
// qui est interdit, l'API et la RLS refusent de toute façon.
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { creerApi, type Api } from './api'
import { supabase as clientSupabase } from './supabase'

export type Role =
  'proprietaire' | 'administrateur' | 'media_buyer' | 'logistique' | 'confirmatrice' | 'livreur'

export type Droit =
  | 'equipe.voir'
  | 'equipe.gerer'
  | 'organisation.modifier'
  | 'audit.voir'
  | 'organisation.supprimer'
  | 'configuration.voir'
  | 'configuration.modifier'
  | 'tresorerie.voir'
  | 'tresorerie.gerer'
  | 'commandes.voir'
  | 'commandes.gerer'
  | 'produits.voir'
  | 'produits.gerer'

export const NOMS_ROLES: Record<Role, string> = {
  proprietaire: 'Propriétaire',
  administrateur: 'Administrateur',
  media_buyer: 'Media buyer',
  logistique: 'Logistique',
  confirmatrice: 'Confirmatrice',
  livreur: 'Livreur',
}

export type Organisation = { id: string; nom: string; role: Role }

export type EtatSession = {
  pret: boolean
  session: Session | null
  organisations: Organisation[]
  organisation: Organisation | null
  droits: Droit[]
}

export type ContexteSession = EtatSession & {
  supabase: SupabaseClient | null
  api: Api
  peut: (d: Droit) => boolean
  choisir: (id: string) => void
  recharger: () => Promise<void>
  deconnecter: () => Promise<void>
}

const CLE_ORGANISATION = 'konfirm.organisation'

export const Contexte = createContext<ContexteSession | null>(null)

export function useSession(): ContexteSession {
  const c = useContext(Contexte)
  if (!c) throw new Error('useSession hors de SessionProvider')
  return c
}

function lireOrganisation(): string | null {
  try {
    return localStorage.getItem(CLE_ORGANISATION)
  } catch {
    return null
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const supabase = clientSupabase
  const [session, setSession] = useState<Session | null>(null)
  // Sans Supabase configuré, rien à attendre : on affiche tout de suite la connexion.
  const [pret, setPret] = useState(!clientSupabase)
  const [organisations, setOrganisations] = useState<Organisation[]>([])
  const [choisie, setChoisie] = useState<string | null>(lireOrganisation)
  const [droits, setDroits] = useState<Droit[]>([])

  const deconnecter = useCallback(async () => {
    await supabase?.auth.signOut()
    setOrganisations([])
    setDroits([])
  }, [supabase])

  const api = useMemo(
    () =>
      creerApi(supabase, lireOrganisation, () => {
        void deconnecter()
      }),
    [supabase, deconnecter],
  )

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setPret(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_evt, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [supabase])

  const uid = session?.user.id
  const recharger = useCallback(async () => {
    if (!uid) return
    try {
      const orgs = await api<Organisation[]>('/organisations')
      setOrganisations(orgs)
      const garde = orgs.find((o) => o.id === lireOrganisation()) ?? orgs[0] ?? null
      try {
        if (garde) localStorage.setItem(CLE_ORGANISATION, garde.id)
        else localStorage.removeItem(CLE_ORGANISATION)
      } catch {
        // stockage indisponible : on garde le choix en mémoire
      }
      setChoisie(garde?.id ?? null)
      if (garde) {
        const c = await api<{ droits: Droit[] }>('/organisations/courante')
        setDroits(c.droits)
      } else setDroits([])
    } finally {
      setPret(true)
    }
  }, [api, uid])

  useEffect(() => {
    if (uid) void recharger()
  }, [uid, recharger])

  const choisir = useCallback(
    (id: string) => {
      try {
        localStorage.setItem(CLE_ORGANISATION, id)
      } catch {
        // rien à faire
      }
      setChoisie(id)
      void recharger()
    },
    [recharger],
  )

  const organisation = organisations.find((o) => o.id === choisie) ?? null
  const valeur: ContexteSession = {
    pret,
    session,
    organisations,
    organisation,
    droits,
    supabase,
    api,
    peut: (d) => droits.includes(d),
    choisir,
    recharger,
    deconnecter,
  }
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
}
