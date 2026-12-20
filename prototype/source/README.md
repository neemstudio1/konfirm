# Konfirm — prototype (données de démo)

SaaS de confirmation de commandes COD par agent IA WhatsApp, multi-boutiques Shopify, 15 marchés africains.

## Lancer en local
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # génère dist/index.html (un seul fichier, partageable)
```

## Stack du prototype
React 18 + TypeScript + Tailwind + React Router + Recharts + lucide-react (Vite).
Tout est côté client : `src/store.tsx` simule le backend (webhooks Shopify, agent, relances).

## Structure
- `src/data/mock.ts` — pays, boutiques, produits, génération des commandes et conversations
- `src/store.tsx` — état global, actions, simulation d'une commande, classifieur de l'agent (règles qui imitent le LLM)
- `src/components/` — mise en page, chat WhatsApp, composants UI, blocs commande
- `src/pages/` — une page par écran

## Passage en production (Next.js)
Les pages sont des composants React purs : elles se déplacent telles quelles dans `app/(dashboard)/<route>/page.tsx` (App Router).
Le store devient des appels à l'API FastAPI + Supabase ; `classify()` est remplacé par l'appel au LLM côté serveur.
