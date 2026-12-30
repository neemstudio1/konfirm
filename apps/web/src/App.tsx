import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import { SessionProvider, useSession } from './lib/session'
import { ToastProvider } from './lib/toast'
import { ROUTES } from './navigation'
import Bienvenue from './pages/auth/Bienvenue'
import { CadreAuth, retenirApres } from './pages/auth/Cadre'
import Connexion from './pages/auth/Connexion'
import Inscription from './pages/auth/Inscription'
import Invitation from './pages/auth/Invitation'
import { MotDePasseOublie, NouveauMotDePasse } from './pages/auth/MotDePasse'
import Retour from './pages/auth/Retour'
import {
  Agences,
  Boutiques,
  Comptes,
  Integrations,
  Marches,
  Transitaires,
} from './pages/Configuration'
import Clients from './pages/Clients'
import Conversations from './pages/Conversations'
import Commandes from './pages/Commandes'
import FicheCommande from './pages/FicheCommande'
import Equipe from './pages/Equipe'
import Introuvable from './pages/Introuvable'
import PagePrevue from './pages/PagePrevue'
import Parametres from './pages/Parametres'
import WhatsApp from './pages/WhatsApp'

// Écrans déjà construits ; les autres routes affichent « bientôt ».
const ECRANS: Record<string, () => React.ReactElement> = {
  '/equipe': Equipe,
  '/parametres': Parametres,
  '/boutiques': Boutiques,
  '/marches': Marches,
  '/agences': Agences,
  '/transitaires': Transitaires,
  '/comptes': Comptes,
  '/integrations': Integrations,
  '/clients': Clients,
  '/commandes': () => <Commandes />,
  '/commandes/:id': FicheCommande,
  '/a-traiter': () => <Commandes preset="a_traiter" />,
  '/whatsapp': WhatsApp,
  '/conversations': Conversations,
}

// Toute page de l'application exige une session et une organisation.
function Protege() {
  const { pret, session, organisation } = useSession()
  const { pathname } = useLocation()
  if (!pret) return <CadreAuth titre="Chargement…">{null}</CadreAuth>
  if (!session) {
    retenirApres(pathname)
    return <Navigate to="/connexion" replace />
  }
  if (!organisation) return <Navigate to="/bienvenue" replace />
  return <Outlet />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/connexion" element={<Connexion />} />
      <Route path="/inscription" element={<Inscription />} />
      <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
      <Route path="/nouveau-mot-de-passe" element={<NouveauMotDePasse />} />
      <Route path="/auth/retour" element={<Retour />} />
      <Route path="/invitation/:jeton" element={<Invitation />} />
      <Route path="/bienvenue" element={<Bienvenue />} />
      <Route element={<Protege />}>
        <Route element={<Layout />}>
          {ROUTES.map((r) => {
            const Ecran = ECRANS[r.path]
            return (
              <Route
                key={r.path}
                path={r.path}
                element={Ecran ? <Ecran /> : <PagePrevue titre={r.titre} module={r.module} />}
              />
            )
          })}
          <Route path="*" element={<Introuvable />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}
