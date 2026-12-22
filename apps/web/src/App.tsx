import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { ROUTES } from './navigation'
import Introuvable from './pages/Introuvable'
import PagePrevue from './pages/PagePrevue'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {ROUTES.map((r) => (
          <Route
            key={r.path}
            path={r.path}
            element={<PagePrevue titre={r.titre} module={r.module} />}
          />
        ))}
        <Route path="*" element={<Introuvable />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
