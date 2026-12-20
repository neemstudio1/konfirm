import ActionsBoard from './pages/ActionsBoard'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { AppProvider } from './store'
import Layout from './components/Layout'
import Calls from './pages/Calls'
import Products from './pages/Products'
import Tests from './pages/Tests'
import ProductCard from './pages/ProductCard'
import Shipments from './pages/Shipments'
import Stock from './pages/Stock'
import Forecast from './pages/Forecast'
import Health from './pages/Health'
import Forwarders from './pages/Forwarders'
import { FinanceOverview, Ledger, Profitability } from './pages/Money'
import { Navigate } from 'react-router-dom'
import AdSpend from './pages/AdSpend'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import OrderDetail from './pages/OrderDetail'
import Conversations from './pages/Conversations'
import Relances from './pages/Relances'
import Abandoned from './pages/Abandoned'
import Deliveries from './pages/Deliveries'
import Customers from './pages/Customers'
import Analytics from './pages/Analytics'
import Stores from './pages/Stores'
import Markets from './pages/Markets'
import Agent from './pages/Agent'
import Team from './pages/Team'
import SettingsPage from './pages/Settings'
import WhatsApp from './pages/WhatsApp'
import Performance from './pages/Performance'
import { Payouts, WeeklyCosts } from './pages/Weekly'
import { Goals, MoneyRules, Reports } from './pages/Pilot'
import { AdFatigue, Observatory, ProductMarketMatrix, Reorder } from './pages/Analyze'
import { Accounts, Integrations } from './pages/Config'
import { WinRatePage } from './components/winrate'
import { Agencies } from './pages/Agencies'
import { HelpGlossary, HelpScreens, HelpStart } from './pages/Help'
import Today from './pages/Today'
import OrderStats from './pages/OrderStats'
import Copilot from './pages/Copilot'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/performance" element={<Performance />} />
            <Route path="/commandes" element={<Orders />} />
            <Route path="/commandes/:id" element={<OrderDetail />} />
            <Route path="/a-traiter" element={<Orders preset="a_traiter" />} />
            <Route path="/conversations" element={<Conversations />} />
            <Route path="/relances" element={<Relances />} />
            <Route path="/formulaires" element={<Abandoned />} />
            <Route path="/livraisons" element={<Deliveries />} />
            <Route path="/appels" element={<Calls />} />
            <Route path="/produits" element={<Products />} />
            <Route path="/tests" element={<Tests />} />
            <Route path="/produits/:id" element={<ProductCard />} />
            <Route path="/expeditions" element={<Shipments />} />
            <Route path="/stock" element={<Stock />} />
            <Route path="/finances/rentabilite" element={<Profitability />} />
            <Route path="/finances/mouvements" element={<Ledger />} />
            <Route path="/finances/pub" element={<Navigate to="/saisie" replace />} />
            <Route path="/saisie" element={<AdSpend />} />
            <Route path="/tests/winrate" element={<WinRatePage />} />
            <Route path="/journee" element={<Today />} />
            <Route path="/journee/tableau" element={<ActionsBoard />} />
          <Route path="/statistiques" element={<OrderStats />} />
          <Route path="/whatsapp/copilote" element={<Copilot />} />
          <Route path="/aide" element={<HelpStart />} />
          <Route path="/aide/ecrans" element={<HelpScreens />} />
          <Route path="/aide/lexique" element={<HelpGlossary />} />
          <Route path="/agences" element={<Agencies />} />
            <Route path="/saisie/frais" element={<WeeklyCosts />} />
            <Route path="/saisie/reversements" element={<Payouts />} />
            <Route path="/finances/regles" element={<MoneyRules />} />
            <Route path="/objectifs" element={<Goals />} />
            <Route path="/rapports" element={<Reports />} />
            <Route path="/matrice" element={<ProductMarketMatrix />} />
            <Route path="/stock/reappro" element={<Reorder />} />
            <Route path="/pub" element={<AdFatigue />} />
            <Route path="/observatoire" element={<Observatory />} />
            <Route path="/comptes" element={<Accounts />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/finances/previsions" element={<Navigate to="/previsions" replace />} />
            <Route path="/previsions" element={<Forecast />} />
            <Route path="/sante" element={<Health />} />
            <Route path="/transitaires" element={<Forwarders />} />
            <Route path="/tresorerie" element={<Navigate to="/finances" replace />} />
            <Route path="/depenses-pub" element={<Navigate to="/saisie" replace />} />
            <Route path="/clients" element={<Customers />} />
            <Route path="/finances" element={<FinanceOverview />} />
            <Route path="/analyse" element={<Analytics />} />
            <Route path="/boutiques" element={<Stores />} />
            <Route path="/marches" element={<Markets />} />
            <Route path="/whatsapp" element={<WhatsApp />} />
            <Route path="/agent" element={<Agent />} />
            <Route path="/equipe" element={<Team />} />
            <Route path="/parametres" element={<SettingsPage />} />
            <Route path="*" element={<Dashboard />} />
          </Route>
        </Routes>
      </HashRouter>
    </AppProvider>
  </React.StrictMode>,
)
