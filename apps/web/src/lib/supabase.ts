// Client Supabase du navigateur : seulement l'URL du projet et la clé publique.
// La connexion (mot de passe, Google, renouvellement des jetons) est gérée par Supabase Auth.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const clePublique = import.meta.env.VITE_SUPABASE_CLE_PUBLIQUE

export const supabase: SupabaseClient | null =
  url && clePublique
    ? createClient(url, clePublique, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null

// Adresse de retour après Google, la confirmation d'e-mail ou le mot de passe oublié.
export const adresse = (chemin: string) => `${window.location.origin}${chemin}`
