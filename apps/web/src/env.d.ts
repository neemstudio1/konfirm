// Ces variables sont publiques : elles finissent dans le navigateur. Jamais de secret ici.
interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_CLE_PUBLIQUE: string
  readonly VITE_SENTRY_DSN?: string
}
