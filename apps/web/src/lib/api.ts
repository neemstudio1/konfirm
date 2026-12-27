// Le seul client HTTP vers l'API Python. Il ajoute le jeton de la session Supabase à
// chaque appel ; en cas de 401, il renouvelle le jeton une fois, puis renvoie à la connexion.
import type { SupabaseClient } from '@supabase/supabase-js'

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export class ErreurApi extends Error {
  constructor(
    public statut: number,
    message: string,
  ) {
    super(message)
  }
}

export type Methode = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
export type Options = { methode?: Methode; corps?: unknown; params?: Record<string, string> }
export type Api = <T>(chemin: string, options?: Options) => Promise<T>

function messageDe(statut: number, corps: unknown): string {
  const detail = (corps as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (statut === 422) return 'Une valeur saisie est refusée : vérifie le formulaire.'
  if (statut >= 500) return 'Le serveur a un souci. Réessaie dans un instant.'
  return 'La demande a échoué.'
}

export function creerApi(
  supabase: SupabaseClient | null,
  organisation: () => string | null,
  surDeconnexion: () => void,
): Api {
  return async function api<T>(chemin: string, options: Options = {}): Promise<T> {
    if (!supabase) throw new ErreurApi(0, 'Supabase n’est pas configuré (VITE_SUPABASE_URL).')
    const appeler = async (jeton: string | undefined) => {
      const entetes: Record<string, string> = {}
      if (jeton) entetes.Authorization = `Bearer ${jeton}`
      const org = organisation()
      if (org) entetes['X-Organisation'] = org
      if (options.corps !== undefined) entetes['Content-Type'] = 'application/json'
      const url = new URL(chemin, BASE)
      for (const [k, v] of Object.entries(options.params ?? {})) url.searchParams.set(k, v)
      return fetch(url, {
        method: options.methode ?? 'GET',
        headers: entetes,
        body: options.corps === undefined ? undefined : JSON.stringify(options.corps),
      })
    }
    let reponse: Response
    try {
      const { data } = await supabase.auth.getSession()
      reponse = await appeler(data.session?.access_token)
      if (reponse.status === 401) {
        const { data: renouvele } = await supabase.auth.refreshSession()
        reponse = await appeler(renouvele.session?.access_token)
        if (reponse.status === 401) {
          surDeconnexion()
          throw new ErreurApi(401, 'Ta session a expiré : reconnecte-toi.')
        }
      }
    } catch (e) {
      if (e instanceof ErreurApi) throw e
      throw new ErreurApi(0, 'Impossible de joindre le serveur. Vérifie ta connexion.')
    }
    const corps: unknown = reponse.status === 204 ? null : await reponse.json().catch(() => null)
    if (!reponse.ok) throw new ErreurApi(reponse.status, messageDe(reponse.status, corps))
    return corps as T
  }
}
