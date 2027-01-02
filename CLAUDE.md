# Konfirm — Dossier de contexte pour Claude Code

> Version du 9 décembre 2026, adaptée le 20 décembre 2026 au choix technique du 19 décembre : backend Python (FastAPI), Docker, Supabase, Brevo. Ce fichier se met à la racine du dépôt, sous le nom `CLAUDE.md`. Il donne à un agent de code (Claude Code, Codex…) tout ce qu'il faut pour construire Konfirm, module par module, jusqu'à la mise en ligne.
>
> Documents compagnons :
> - le cahier des charges V1 (document « Konfirm — Cahier des charges V1 ») ;
> - `docs/schema.sql` (schéma de départ de la base) ;
> - le prototype React publié, référence visuelle et fonctionnelle de chaque écran (code dans `prototype/source/`).

---

## 0. Comment travailler avec ce dossier

### 0.1 Ordre de lecture pour l'agent
1. Lis les sections 1 à 6 une fois, en entier : contexte, arbitrages, règles métier, direction artistique, architecture, données.
2. Pour chaque tâche, relis la fiche du module concerné (section 8) et les écrans du prototype qu'elle cite.
3. Ne tranche jamais seul un **point ouvert** (section 11) : pose la question.

### 0.2 Boucle de travail (une fonction à la fois)
1. **Plan.** Écris un plan court : fichiers touchés, migrations, tests, risques. Attends la validation si le plan touche l'argent, les droits ou une migration destructive.
2. **Code.** Écris-le sur une branche `mX/nom-court`.
3. **Tests d'abord pour les règles métier.** Chaque règle de la section 3 que tu touches a un test qui la prouve.
4. **`docker compose run --rm --build verif` au vert** (ou `make verifier`) : types, lint, tests, scan des secrets. Le crochet pre-commit le relance ; ne le contourne jamais avec `--no-verify`.
5. **Demande de fusion** avec le modèle de la section 9.
6. **Audit Codex**, puis corrections.
7. **Recette par Idriss** sur la version d'essai, puis mise en production.

### 0.3 Règles absolues pour l'agent
- **Ne jamais** dupliquer une formule de calcul : elle vit dans `packages/chiffres` et nulle part ailleurs.
- **Ne jamais** stocker un chiffre qui se calcule (solde, stock disponible, taux, bénéfice).
- **Ne jamais** supprimer physiquement un fait (commande, mouvement d'argent, statut). On annule par un mouvement inverse ou un changement de statut.
- **Ne jamais** laisser une requête lire une autre organisation : toute table métier a `organisation_id` et une règle RLS.
- **Ne jamais** envoyer deux fois le même message WhatsApp : clé d'idempotence obligatoire.
- **Ne jamais** mettre de secret dans le code, une URL, un log ou un message d'erreur.
- **Ne jamais** laisser l'IA modifier une donnée sans validation humaine, sauf les actions listées comme permises pour l'agent de confirmation.
- **Ne jamais** utiliser de cartes avec un bord coloré sur le côté, ni de pastilles génériques (section 4).
- Écris l'interface en **français simple**, en tutoyant, sans jargon. Montants en francs CFA, notés « 12 500 F ».

### 0.4 Qui est qui
- **Idriss** (NEEM Média) : fondateur et responsable produit. Il n'est pas développeur. Il valide les fiches, recette chaque jalon et répond aux points ouverts. Réponds-lui de façon directe et pédagogique, en français.
- **Le développeur associé** : responsable technique, il relit les plans et les fusions.
- **Claude Code** : écrit le code et les tests.
- **Codex** : auditeur externe de chaque demande de fusion, plus un audit complet à chaque jalon.

---

## 1. Le produit

### 1.1 En une phrase
Konfirm est un SaaS pour les e-commerçants COD (paiement à la livraison) en Afrique. Il :
- confirme chaque commande Shopify par un agent IA sur WhatsApp ;
- suit chaque produit du test à la vente ;
- gère le stock, les expéditions, les agences de livraison et la trésorerie ;
- dit chaque matin quoi faire, dans l'ordre, avec l'argent en jeu.

### 1.2 Le problème
- En COD, une grosse part des commandes n'est jamais livrée : faux numéros, injoignables, clients qui nient avoir commandé, litiges de prix, reports.
- La confirmation se fait à la main, souvent par la 3PL, qui appelle les clients.
- Les vendeurs pilotent avec un tableur hebdomadaire. Ils savent mal si un produit gagne de l'argent, et où est leur argent : sur les comptes, chez les agences, en stock ou en transit.

### 1.3 La vision
Simplifier vraiment la gestion d'un e-commerce COD en Afrique, et aider à monter jusqu'à 10 à 20 millions de F de bénéfice par mois, même pour quelqu'un qui fait peu d'efforts. On garde toutes les informations, mais on les présente clairement : on passe d'un outil qu'on lit à un outil qui dit quoi faire.

### 1.4 Marchés
15 pays :
| Code | Pays | Code | Pays | Code | Pays |
|---|---|---|---|---|---|
| CI | Côte d'Ivoire | SN | Sénégal | CM | Cameroun |
| MA | Maroc | ML | Mali | BF | Burkina Faso |
| KE | Kenya | CD | RD Congo | GA | Gabon |
| CG | Congo-Brazzaville | GN | Guinée | NE | Niger |
| TD | Tchad | ZM | Zambie | CF | Centrafrique |

Devises : FCFA (XOF et XAF) pour la plupart ; MAD, KES, CDF, GNF et ZMW ailleurs, affichés aussi en équivalent FCFA.

### 1.5 Méthode e-commerce des utilisateurs (à respecter dans l'outil)
- Recherche produit → **test de 2 jours par marché** sans stock → validation ou rejet selon leurs propres critères → commande de stock → suivi de rentabilité chaque semaine par produit et par marché.
- Catégories de prix : **low ticket** < 15 000 F, **middle ticket** 15 000 à 29 900 F, **high ticket** > 29 900 F (réglables).
- Semaines du **mercredi au mardi**, notées **W49-26**.
- Le stock est payé à la commande ; le transit est payé à la réception.
- Postes de dépenses du tableur actuel : AdSpend Evergreen, AdSpend Testing, coût de livraison, créas evergreen et testing, Shopify apps et thème, coût d'achat stock, coût de transit, coûts divers.
- Ils travaillent avec une 3PL : ML Ship Africa, qui reçoit aujourd'hui les commandes par webhook Shopify manuel.

---

## 2. Historique des décisions (ce qui a été arbitré, et pourquoi)

Ordre chronologique. Ces décisions sont **acquises** : ne les remets pas en cause sans le demander.

| Date | Décision | Raison |
|---|---|---|
| Juillet 2026 | Agent IA de confirmation sur WhatsApp, commandes Shopify par webhook, plusieurs boutiques | Point de départ du projet |
| Nov. 2026 | Le client connecte son propre WhatsApp par QR code (façon Wasender), puis passage à l'API officielle Meta | Démarrage immédiat, sans attendre Meta |
| Nov. 2026 | Webhook Shopify manuel d'abord, puis une app Shopify Konfirm COD (formulaire façon EasySell) | Ouvrir vite, puis couvrir du formulaire à la livraison |
| Nov. 2026 | Filtres multi-sélection boutiques et marchés, plus un filtre de période, qui mettent à jour toutes les stats | Demande d'Idriss |
| 2 déc. | Appels IA (WhatsApp Calling puis téléphone) réservés au forfait Business, **après la V1** | Coût et complexité (voir 10.3) |
| 2 déc. | Équipe : dev associé + Claude Code + Codex auditeur | — |
| 4 déc. | Tests produits sans stock : l'agent annonce une rupture, propose de réserver et prévient au retour du stock | Méthode des utilisateurs |
| 4 déc. | Deux vues d'argent, jamais additionnées (trésorerie et vue à l'unité) | Éviter le double comptage |
| 5 déc. | Récupération des commandes perdues : scénarios, raisons de perte, commandes incomplètes, événements « livrée » vers Meta | Inspiré d'iClosed |
| 6 déc. | **Pas de connexion Facebook Ads** : la pub est saisie chaque semaine par produit × boutique × pays | Trop compliqué à gérer |
| 6 déc. | Un seul filtre de période pour tout l'outil ; semaine = 8 tuiles + liste plus ancienne | Lisibilité |
| 6 déc. | Menu : 4 raccourcis + bouton jaune « Saisie de la semaine » + 4 rubriques (Pilotage, Ventes, Produits, Configuration), le reste en sous-onglets | Simplicité |
| 6 déc. | **Une seule source de vérité** : tous les compteurs sont calculés à partir des commandes, avec une seule définition par chiffre | Le CA livré différait entre deux écrans |
| 6 déc. | Interdits de DA : cartes avec un bord coloré sur le côté, pastilles et filtres génériques | Look « vibe-codé » |
| 7 déc. | Page **Ta journée** : décisions du jour, maillon faible, paliers, régularité. Copilote WhatsApp du matin | Passer d'un outil qu'on lit à un outil qui dit quoi faire |
| 7 déc. | Saisie par capture d'écran et menu en 5 espaces : **plus tard**, pas en V1 | — |
| 8 déc. | Filtre **niche** global ; page Statistiques des commandes ; historique Shopify importé ; définition de « valeur sûre » | Saisonnalité, budget par jour et par heure |
| 9 déc. | **27 niches** validées, chacune avec son illustration | Référentiel commun avec Kasuwa |
| 9 déc. | Ta journée animée (bonjour/bonsoir, ciel selon l'heure, livreur, avion, bateau) ; cartes d'actions illustrées ; **Tableau des actions** (Kanban) | Plaisir d'usage |
| 9 déc. | Règles anti-empilement des actions (section 3.6) | Le tableau ne doit pas devenir une poubelle |
| 9 déc. | **Kolis**, assistant IA flottant (mascotte colis), coach e-commerce COD | Questions rapides partout |
| 19 déc. | Backend en **Python** (FastAPI, Procrastinate) au lieu de Node ; tout tourne dans **Docker** ; Supabase (base et connexion) et Brevo (e-mails) restent en ligne ; contrôles qualité en local | Une seule commande pour démarrer, pas de Redis, pas de CI distante |
| 20 déc. | Paiement des abonnements par **Chariow** (au lieu de Stripe, CinetPay ou FedaPay) | Choix du dev associé |
| 20 déc. | **Pas d'app Shopify publique** (M15 supprimé) : une simple connexion de la boutique (OAuth) remplace le webhook manuel. Pas de formulaire COD Konfirm ni de Shopify Billing. Stock mis à jour sur la boutique par l'API. Commandes incomplètes et événements vers Meta passent en phase 2 | Choix du dev associé : moins de travail, pas de relecture App Store |
| 22 déc. | Connexion avec **Google** en plus de l'e-mail + mot de passe | Inscription plus rapide ; l'e-mail reste pour ceux qui n'ont pas de compte Google (confirmatrices, livreurs) |
| 27 déc. | **Pas de Wasender** : le QR code passe par **WAHA**, hébergé par nous dans Docker (moteur GOWS) | Le coût ne dépend plus du nombre de numéros connectés |
| 31 déc. | Transcription des vocaux : **ElevenLabs** (Speech to Text, modèle Scribe) ; plafond de minutes par organisation et par jour ; secours possible par une API au format d'OpenAI (Groq…) | Clé ElevenLabs déjà disponible ; ElevenLabs est aussi prévu pour la voix des appels (phase 2) |
| 1er janv. 2027 | Règles d'envoi WhatsApp révisées (17 sur 55) : J0 sans envoi automatique, 8 paliers, quotas sur les seuls inconnus (réponses sans limite), relance 2 h après le dernier message d'un client qui a déjà répondu, « À traiter » après 4 h sans réponse | Chauffer plus vite sans exposer le numéro ; valeurs dans `reglages.py` |
| 2 janv. 2027 | « En train d'écrire… » au rythme d'un humain : 80 à 130 ms par caractère, 3 à 45 s, 1 à 3 pauses au-delà de 150 caractères, indicateur relancé toutes les 8 à 12 s (remplace les règles 23 et 24 du PDF) | Un long message tapé en quelques secondes trahit le robot |
| En attente | Organisation agences / livreurs maison par pays | Idriss doit la préciser : **ne pas coder M7 avant** |

---

## 3. Règles métier (à prouver par des tests)

### 3.1 Temps
- **Semaine** : du mercredi 00:00 au mardi 23:59, à l'heure de l'organisation. Libellé `W{iso}-{aa}`, où `iso` est le numéro ISO du mardi de la semaine. Exemple : W49-26.
- Une commande **livrée** compte dans la semaine (et le jour) de sa **livraison**.
- **Filtre de période global** : aujourd'hui, hier, cette semaine, semaine passée, 7, 30 ou 90 jours, ce mois, tout, une semaine précise, ou une plage libre. Comparaison avec la période précédente de même durée.
- **Compteurs au jour près.** La pub, saisie à la semaine, est répartie au **prorata des jours** de la semaine couverts par la période. Pour la semaine en cours, on compte les jours écoulés.
- **Écrans avec leur propre fenêtre** : Santé du business (en direct), Objectifs (mois en cours), Rapport de la semaine, Prévisions, Ta journée (hier, 7 jours, 28 jours).
- **Heures locales** : les heures affichées (statistiques par heure) et les relances utilisent le fuseau du marché de la commande.
- **Avertissement d'implémentation.** Pour avancer de semaine en semaine, ne fais pas de calcul en millisecondes : il dérive au changement d'heure. Utilise `debutSemaine(x + 7 jours + 12 h)` ou une bibliothèque de dates avec fuseau.

### 3.2 Définitions des chiffres
| Chiffre | Daté au | Calcul |
|---|---|---|
| Commandes reçues | jour de la commande | toutes, **hors commandes de test** |
| Confirmées | jour de la commande | statut ∈ {confirmée, envoyée, en livraison, livrée, refusée} |
| Taux de confirmation | jour de la commande | confirmées ÷ reçues |
| Livrées, unités, **CA livré** | **jour de la livraison** | CA = montant réellement encaissé |
| Taux de livraison | jour de la commande | parmi les confirmées de la période, part déjà livrée (« dcoh ») |
| Coût des retours | jour de la commande | colis refusés × coût du retour |
| Pub par produit | semaine | saisie à la semaine, au prorata des jours |
| Pub des tests, charges | jour du mouvement | rattachées au pays du compte débité |

**Formules.**
- **Bénéfice opérationnel** = CA livré − (achat + transit) × unités vendues − livraison − retours − commission − pub produits − pub des tests − charges.
- **Marge après pub** (niveau produit) = même calcul **sans** pub des tests ni charges.
- **CPA max** (par commande livrée) = prix encaissé − achat − transit − livraison − part des refus − commission.
- **CPA max Facebook** = bénéfice avant pub × taux de confirmation × taux de livraison du pays.
- **CPL** = pub ÷ commandes. **CPA réel** = pub ÷ commandes livrées.
- **Couverture du stock** (semaines) = stock disponible ÷ ventes moyennes des 3 dernières semaines.
- **Win rate** = produits gagnants ÷ produits testés.
  - Un produit compte une fois par groupe (global, boutique, marché, niche…).
  - Il est **gagnant** s'il est validé dans au moins un marché du groupe, **testé** s'il a un verdict.
  - Les tests en cours ne comptent pas.
- **Valeur sûre** :
  - **semaine solide** = au moins une livraison, livraisons ≥ 70 % de la médiane des 12 dernières semaines, et marge − pub > 0 ;
  - **régularité** = nombre de semaines solides sur les 8 dernières ;
  - **valeur sûre** = régularité ≥ 7/8, tendance des 4 dernières semaines ≥ 90 % des 4 précédentes, et bénéfice de la période > 0.
- **Saisonnalité d'une niche (mois m)** = (part de la niche dans les commandes du mois m) ÷ (part moyenne de la niche sur 12 mois). On retire ainsi l'effet de la croissance du business.

**Règles d'exclusion.**
- Les commandes de test ne comptent dans **aucun** taux.
- Une ligne (fiche × semaine) dont la pub n'est pas saisie compte pour 0, et une alerte est levée. **Aucune exclusion silencieuse.**
- **Filtre niche actif** : les charges générales et la pub des tests ne sont pas déduites, et l'écran l'affiche.

**Objectifs par défaut** : confirmation 75 %, livraison 65 % (livrées ÷ confirmées).

**Commande à plusieurs unités** : encaissé = montant réel (dans la démo, la 2e unité est à 70 % du prix). Achat et transit par unité ; livraison par commande ; commission en % de l'encaissé.

### 3.3 Argent
1. **Deux vues, jamais additionnées.**
   - **Trésorerie** : l'achat de stock sort à la **création de l'expédition**, le transit à la **réception**, une seule fois.
   - **Vue à l'unité** : chaque commande livrée porte achat × unités et transit × unités. Elle sert à décider et ne redéduit rien de la trésorerie.
2. **Tout mouvement touche le compte d'un pays** (Mobile Money ou banque). Un virement entre pays ne change ni le CA ni le bénéfice.
3. **Livrée = payée** côté CA. L'argent est « chez l'agence » jusqu'au reversement.
4. **Effets de chaque action** (à coder dans les services, et à tester) :

| Action | Trésorerie du pays | Chez l'agence | Stock | CA livré |
|---|---|---|---|---|
| Commande livrée | — | + montant − frais | − unités | + montant (jour de livraison) |
| Colis refusé | — | − coût du retour | + unités (retour) | — |
| Reversement d'agence | + montant reçu | − (reçu + frais) | — | — |
| Pub par produit (saisie) | − compte choisi | — | — | — |
| Pub d'un test | − compte choisi | — | — | — |
| Création d'expédition | − achat | — | + en transit | — |
| Réception | − transit réel | — | transit → disponible (sans les défectueux) | — |
| Frais de la semaine | − compte choisi | — | — | — |
| Apport / virement | ± comptes | — | — | — |

5. **Catégories.**
   - Sorties : Pub evergreen, Pub testing, Coût de livraison, Créas evergreen, Créas testing, Shopify apps et thème, Coût d'achat stock, Coût de transit, Coût divers, plus des catégories libres.
   - Entrées : Reversement livreurs, Apport, Remboursement, Autre entrée.
6. **Contrôles de cohérence** (affichés dans « Comment l'argent bouge ») :
   - lignes sans pub saisie ;
   - reversements en retard (plus de 2 semaines) ;
   - expéditions arrivées mais non réceptionnées ;
   - tests sans pub ;
   - comptes à découvert ;
   - sorties « Pub evergreen » sans produit ni pays ;
   - invariant : encaissé chez les clients = reversé + frais des agences + encore chez elles.

### 3.4 Cycle d'un produit
- Phases : `test` → (`valide` → `a_commander` → `transit` → `vente`) ou `rejete`.
- **Statut par produit × pays** : En vente, À recommander (couverture < 3 semaines, seuil réglable), En rupture, En transit, À commander, En pause, Arrêté.
- **Test.**
  - Saisie : photo, nom, **niche (27)**, boutique, marchés, prix de vente, prix d'achat, pays d'achat, poids, dimensions, transport prévu, budget.
  - Durée de 2 jours par défaut. Mise à jour possible à tout moment, mais la conclusion est conseillée à partir de J+2.
  - Aucun critère imposé : c'est l'utilisateur qui conclut.
  - Commandes du test : remontées par Shopify, ou saisies à la main si la boutique n'est pas reliée.
- **Fiche de rentabilité estimée** par marché : transitaire, transit, livraison, retours, coût total, bénéfice avant pub, CPA max par commande livrée, CPA max Facebook.
- **Produit en test** : l'agent annonce une rupture, propose de réserver et met le client en liste d'attente.
  - Validé → Push to catalog.
  - Rejeté → la liste d'attente est prévenue et annulée.
- **Expédition**. Arrivée prévue = **3 jours de préparation** + délai du transitaire (avion ou bateau). Retard = jours après l'arrivée prévue.
- **Réception** : unités reçues, défectueuses (0 par défaut), poids réel → transit recalculé. Le stock augmente, la fiche passe En vente et la liste d'attente est prévenue.
- **Stock** : par produit × pays, partagé entre boutiques. Il baisse à la livraison et remonte avec les retours.

### 3.5 Niches (référentiel, 27, dans cet ordre)
01 Auto et Moto · 02 Santé et Bien-être · 03 Beauté et Soins personnels · 04 Mode et Accessoires · 05 Technologie et Gadgets · 06 Maison et Décoration · 07 Cuisine et Alimentation · 08 Entretien et Nettoyage · 09 Salle de bain et Hygiène · 10 Bébés et Petite enfance · 11 Maternité et Grossesse · 12 Parents et Famille · 13 Sport et Fitness · 14 Sommeil et Confort · 15 Seniors et Mobilité · 16 Voyage et Mobilité · 17 Sécurité et Protection · 18 Bricolage et Outillage · 19 Création de Contenu · 20 Jeux et Divertissement · 21 Bureau et Business · 22 Agriculture, Jardin et Élevage · 23 Anti-nuisibles · 24 Couple et Intimité · 25 Animaux de compagnie · 26 Éducation et Apprentissage · 27 Énergie et Autonomie.

Chaque niche a une illustration SVG dédiée et une teinte : voir `prototype/source/src/components/nicheArt.tsx`.

### 3.6 Décisions du jour et Tableau des actions
- **Génération**, recalculée toutes les 15 minutes. Chaque décision a : type, objet, titre, raison, montant (par mois ou en jeu), urgence, responsable et temps estimé. Les types :

| Type | Déclencheur | Montant | Responsable | Temps |
|---|---|---|---|---|
| pub | CPA réel > CPA max | perte par jour × 30 | media buyer | 5 min |
| crea | fatigue (CPA +25 % et livraisons en baisse) | — | media buyer | 30 min |
| reversement | agence sans reversement depuis ≥ 2 semaines | montant dû | propriétaire | 5 min |
| stock | rupture ou couverture faible (les 3 plus coûteuses, le reste regroupé) | marge après pub × vitesse × semaines sans stock | logistique | 10 min |
| humain | commandes « À traiter » | — | confirmatrice | 20 min |
| saisie | pub de la semaine passée non saisie | — | media buyer | 15 min |
| reception | expédition arrivée non réceptionnée | — | logistique | 5 min |
| decouvert | compte à découvert | — | propriétaire | 5 min |
| test | test de 2 jours ou plus à conclure | — | propriétaire | 10 min |

- **Ordre** : urgence effective, puis ancienneté, puis montant.
- **Règles anti-empilement** :
  1. 3 jours d'attente ou 2 reports → +1 cran d'urgence ; 5 jours → urgent.
  2. 2 reports (« Plus tard ») maximum par décision.
  3. 3 actions « En cours » maximum par personne.
  4. Une action faite s'efface au bout de 24 h. Les actions perso faites sont purgées après 7 jours.
  5. Une action perso qui n'a pas bougé depuis 5 jours affiche « Toujours utile ? » (Garder / Retirer). À 10 jours, elle est retirée.
  6. La colonne « À faire » montre les 5 plus urgentes, plus un bouton « voir les N autres ».
- Le statut d'une décision est le même partout : Ta journée, Tableau des actions, copilote WhatsApp (réponse « Fait »).

### 3.7 Commandes
- **Statuts** :
  - parcours principal : `nouvelle` → `contactee` → `confirmee` → `envoyee` → `en_livraison` → `livree` ;
  - statuts de côté : `discussion`, `a_traiter`, `reportee`, `liste_attente`, `injoignable`, `annulee`, `refusee`.
- **Trajet des commandes** (filtres de la liste) : 4 arrêts.
  1. À confirmer : nouvelle, contactée, en discussion, à traiter.
  2. À relancer : injoignable, reportée, liste d'attente.
  3. En route : confirmée, envoyée, en livraison.
  4. Livrées.
- **Sortie de route** : Perdues (annulées, refusées).
- **Motifs** : pas de réponse, numéro sans WhatsApp, numéro invalide, n'a pas commandé, prix contesté, a changé d'avis, doublon, adresse hors zone, absent à la livraison, refus à la porte, test (ne veut pas attendre).
- **Pays d'une commande**, cherché dans cet ordre :
  1. marché unique de la boutique ;
  2. pays de l'adresse de livraison ;
  3. champ Fournisseur ;
  4. indicatif du téléphone.
- **Produit inconnu** (ID Shopify sans fiche) : la commande va dans la file « Produits reçus sans fiche ».

---

## 4. Direction artistique (obligatoire)

Référence : le prototype publié, et `prototype/source/src/index.css`, `tailwind.config`, `components/ui.tsx`, `components/spots.tsx`, `components/nicheArt.tsx`, `components/daySky.tsx`, `components/kolis.tsx`.

- **Couleurs** : bleu nuit (barre latérale, éléments forts) et jaune (accent, bouton principal « Saisie de la semaine », chiffres clés). Rouge, vert et orange sont réservés aux indicateurs. Mode clair et mode sombre (bleu). Les couleurs passent par des variables CSS (`--navy`, `--gold`, `--surface`, `--ink`, `--muted`, `--line`, `--pos`, `--neg`, `--warn`, `--c1`, `--c2`).
- **Motifs signature** :
  - `.kticket` : ticket avec talon perforé, pour les montants importants ;
  - `.ktag` : étiquette de colis, pour les filtres et les vues rapides ;
  - `.kroad` et `.kroad-v` : route bleu nuit à ligne jaune pointillée, pour les parcours et la progression ;
  - grands numéros de section dorés à contour bleu nuit.
- **Illustrations** :
  - `Spot` : 15 sujets (megaphone, film, boxes, truckCoins, chat, clipboard, boxCheck, flask, wallet, phone, scooter, bank, calm, hourglass, board) ;
  - une illustration par niche ;
  - le ciel animé de Ta journée ;
  - la mascotte Kolis.
- **Animations** : elles symbolisent le mouvement (livreur à scooter, camionnette, avion, porte-conteneurs, fenêtres de la ville qui s'allument). Elles sont coupées si `prefers-reduced-motion`.
- **Interdits** :
  - cartes ou éléments avec un **bord coloré sur un côté**, ou une barre de couleur latérale ou en haut ;
  - pastilles et chips génériques façon « autre SaaS » pour les filtres ;
  - dégradés décoratifs sans sens ;
  - emoji dans l'interface.
- **Graphiques** :
  - recharts dans le prototype ;
  - palette catégorielle fixe, dont la couleur suit l'entité et non son rang ;
  - une seule échelle par graphique ;
  - toujours une infobulle au survol ;
  - légende dès qu'il y a 2 séries ou plus.
- **Textes** : français simple, tutoiement, phrases courtes, chiffres en F (`12 500 F`, `1,2 M F`). Une aide (?) dans l'en-tête de chaque page renvoie au guide des écrans.

---

## 5. Architecture et conventions de code

### 5.1 Pile technique
| Bloc | Choix |
|---|---|
| Interface | React 18 + TypeScript + Vite + Tailwind (portage du prototype), servie par nginx |
| Espace livreur | même application, route mobile, installable (PWA) |
| API | Python 3.12 + FastAPI |
| Workers | Python 3.12 + Procrastinate ; la file vit dans Postgres (schéma `taches`), sans Redis |
| Base et connexion | Supabase : Postgres + RLS, Auth, Storage, Realtime. Deux projets : test et prod |
| E-mails | Brevo : API pour Python (`konfirm_api.emails.envoyer_email`, seul point d'envoi), SMTP pour Supabase Auth |
| IA | API Anthropic (Claude) : modèle rapide pour classer, modèle plus fort pour Kolis |
| WhatsApp | adaptateur `qr` (WAHA, dans Docker, décision du 27 déc.) puis adaptateur `cloud` (API Meta) |
| Paiement | Chariow pour les abonnements |
| Exécution et livraison | Docker : `docker compose up` en local, images `prod` pour la mise en ligne |
| Qualité | En local : ruff, mypy, pytest, ESLint, Prettier, tsc, Vitest, gitleaks. Sentry, Codex |

### 5.2 Monorepo
```
apps/web            interface (pages, composants, design system), portage du prototype
apps/api            FastAPI : webhooks Shopify / paiements / WhatsApp, actions métier, e-mails
apps/workers        Procrastinate : envoi WhatsApp, relances, copilote, décisions, calculs, import Shopify
packages/chiffres   SEULES définitions des calculs (section 3), module Python + tests sur jeux connus
packages/db         migrations SQL et commande `migrer`
outils/verif        tous les contrôles qualité, dans un conteneur
docs/               cahier des charges, schema.sql
prototype/          prototype (lecture seule, référence) : le code est dans prototype/source/
```

Les adaptateurs externes auront leur dossier quand leur module commencera.

**Règles propres à cette pile**
- Le web ne calcule aucun chiffre métier : il affiche ce que l'API renvoie.
- Une variable `VITE_…` est publique. La clé `service_role`, le secret JWT et les clés Brevo restent dans le `.env` de l'api et du worker.
- Le `.env` ne va ni dans Git ni dans une image Docker.
- Une migration appliquée ne se modifie plus : on en écrit une nouvelle.
- Dans `public`, que l'API de Supabase expose, toute table a sa règle RLS et toute vue est en `security_invoker`. Le technique va dans un autre schéma.

### 5.3 Conventions
- **Argent** : entiers en F CFA (`bigint` en SQL, `int` en Python), jamais de flottants. Pour une autre devise, stocke aussi `montant_local`, `devise` et `taux`.
- **Dates** : `timestamptz` en UTC. Le fuseau vient du marché ; le début de semaine, de l'organisation.
- **Identifiants** : UUID. Les noms de tables et de colonnes sont en français, en snake_case, comme dans `schema.sql`.
- **Idempotence** :
  - webhooks dédoublonnés par (boutique, id Shopify) ;
  - envois dédoublonnés par une clé unique ;
  - les tâches planifiées prennent un verrou par organisation.
- **Événements de domaine** : chaque action métier (« commande livrée », « réception »…) passe par **un service unique** qui écrit tous ses effets dans une **seule transaction** (tableau 3.3).
- **Droits** : RLS sur chaque table, en plus du contrôle dans l'API. Les tests RLS sont obligatoires pour chaque nouvelle table.
- **Tests** :
  - unitaires pour `packages/chiffres` ;
  - d'intégration pour chaque service métier, sur une vraie base de test ;
  - de bout en bout (Playwright) pour chaque jalon.
- **Langue** : code et commentaires en français ou en anglais (au choix, mais constant) ; textes de l'interface en français, prévus pour une traduction anglaise (i18n).
- **Logs** : jamais de téléphone complet ni de secret ; masquer (`+225 07 •• •• 12`).

---

## 6. Données

Le schéma de départ complet est dans `docs/schema.sql` : 68 tables en 10 domaines, avec les règles RLS et les vues. Principes :
1. On **stocke les faits** et on **calcule les chiffres**.
2. Les vues `v_*` et la vue matérialisée `agregats_jour` sont recalculées à chaque changement de commande, plus un recalcul complet chaque nuit pour contrôle.
3. L'historique Shopify importé est stocké déjà agrégé (`historique_commandes_jour` : fiche × jour × commandes).

**Origine de chaque donnée.**
- **Shopify** : commandes, historique, produits inconnus.
- **WhatsApp** : messages, positions, vocaux, STOP.
- **Agent IA** : intention, statut proposé, confiance, motif.
- **Saisie** :
  - configuration (marchés, coûts, agences, transitaires, comptes, équipe) ;
  - produits et tests ;
  - expéditions et réceptions ;
  - **pub de la semaine**, frais, reversements ;
  - statuts de livraison (ou import d'un message d'agence validé par un humain) ;
  - actions perso.
- **Calcul** : tout le reste.

---

## 7. Le prototype de référence

Il est dans `prototype/source/` : Vite + React + TypeScript + Tailwind, données de démo générées en mémoire. Il sert de **spécification visuelle et fonctionnelle**. On porte ses écrans ; on ne porte pas ses données de démo.

### 7.1 Écrans → fichiers
| Route | Fichier | Module |
|---|---|---|
| `/journee`, `/journee/tableau` | pages/Today.tsx, pages/ActionsBoard.tsx | M13 |
| `/` | pages/Dashboard.tsx | M12 |
| `/statistiques` | pages/OrderStats.tsx | M12 |
| `/observatoire`, `/rapports` | pages/Analyze.tsx (Observatory, Reports) | M12 |
| `/sante` | pages/Health.tsx | M12 |
| `/pub` | pages/Analyze.tsx (AdFatigue) | M12 |
| `/previsions`, `/objectifs` | pages/Forecast.tsx, Goals | M12 |
| `/performance`, `/analyse` | pages/Performance.tsx, pages/Analytics.tsx | M12 |
| `/finances`, `/finances/*`, `/comptes` | pages/Money.tsx et les composants Finance* | M11 |
| `/saisie`, `/saisie/frais`, `/saisie/reversements` | pages/AdSpend.tsx, pages/Weekly.tsx | M11 |
| `/commandes`, `/commandes/:id`, `/a-traiter` | pages/Orders.tsx, pages/OrderDetail.tsx | M3 |
| `/clients` | pages/Customers.tsx | M3 |
| `/conversations` | pages/Conversations.tsx | M4 |
| `/whatsapp`, `/whatsapp/copilote` | pages/WhatsApp.tsx, pages/Copilot.tsx | M4, M13 |
| `/agent` | pages/Agent.tsx | M5 |
| `/relances` | pages/Relances.tsx | M6 |
| `/formulaires` | pages/Abandoned.tsx | phase 2 |
| `/livraisons`, `/agences` | pages/Deliveries.tsx, pages/Agencies.tsx | M7 |
| `/tests`, `/tests/winrate`, `/produits`, `/produits/:id`, `/matrice` | pages/Tests.tsx, pages/Products.tsx, pages/ProductCard.tsx | M8 |
| `/stock`, `/expeditions`, `/stock/reappro`, `/transitaires` | pages/Stock.tsx, pages/Shipments.tsx, pages/Forwarders.tsx | M9, M2 |
| `/boutiques`, `/marches` | pages/Stores.tsx, pages/Markets.tsx | M2 |
| `/equipe`, `/parametres`, `/integrations` | pages/Team.tsx, pages/Settings.tsx, pages/Config.tsx | M1, M2 |
| `/aide`, `/aide/ecrans`, `/aide/lexique` | pages/Help.tsx, data/help.ts | M16 |
| `/appels` | pages/Calls.tsx | phase 2 |
| (partout) | components/Assistant.tsx (Kolis), components/Layout.tsx, components/Filters.tsx | M14, M0 |

### 7.2 Logique à reprendre dans `packages/chiffres`
Dans le prototype, cette logique se trouve, sous `prototype/source/`, dans `src/data/lifecycle.ts`, `src/lib/insights.ts`, `src/lib/analytics.ts` et `src/components/actions.tsx`.
- **Semaines** : `weekStart`, `isoWeek`, `wFull`.
- **Compteurs** : `countsFrom` (compteurs depuis les commandes, livrées datées à la livraison).
- **Économie d'une fiche** :
  - `listingSpan`, `aggPeriod` : sommes exactes au jour près, pub au prorata ;
  - `marginOf` ;
  - `unitSheet` : fiche de rentabilité estimée.
- **Coûts du pays** : `mc` (l'agence remplace les tarifs du marché), `transitUnit`.
- **Analyses** :
  - `productWeeks` ;
  - `fatigueRows` (publicité et fatigue) ;
  - `reorderPairs` (réappro) ;
  - `moneyMap` (où est l'argent) ;
  - `courierDue` (argent chez les agences).
- **Décisions du jour** :
  - `computeBrief` : décisions, maillon faible, paliers ;
  - `useRanked` : urgence effective, reports ;
  - `RULES` : règles anti-empilement.
- **Saisonnalité** : `seasonOf` est **une simulation de démo** ; ne pas la porter. La vraie saisonnalité se calcule sur l'historique.

**Attention** : le prototype calcule en mémoire, côté navigateur. En production, ces calculs vivent dans `packages/chiffres`, sont appelés par l'API et les workers, et s'appuient sur des vues SQL. Les écrans ne font qu'afficher.

---

## 8. Plan de développement, module par module

Les modules s'enchaînent dans cet ordre. Chacun se termine par son critère « fini quand », vérifié par un test automatique quand c'est possible.

**Calendrier**
| Lot | Modules | Semaines | Jours-personne | Jalon |
|---|---|---|---|---|
| 1 Fondations | M0, M1, M2, M3 | S1 à S5 | 29 | J1 |
| 2 Confirmation | M4, M5, M6 | S6 à S9 | 25 | J2 |
| 3 Opérations | M7, M8, M9 | S10 à S13 | 24 | J3 |
| 4 Chiffres et argent | M10, M11 | S14 à S16 | 16 | J4 |
| 5 Pilotage et IA | M12, M13, M14 | S17 à S19 | 23 | J5 |
| 6 Abonnements | M16 | S20 à S21 | 7 | J6 |
| 7 Lancement | M17 | S22 à S23 | 10 | J7 |

À lancer en semaine 1, hors code :
- vérification d'entreprise Meta ;
- compte Shopify Partners (app de connexion et boutique de test), avec la demande d'accès aux données client ;
- comptes au nom de la société ;
- jeu de 200 conversations réelles anonymisées ;
- tableur hebdomadaire actuel (recette des finances).

---

### M0 · Socle technique (4 j)
**Étapes**
1. Créer le monorepo : uv pour Python (mypy strict, ruff), npm pour le web (TypeScript strict, ESLint, Prettier).
2. Créer deux projets Supabase (test, prod) ; un Dockerfile par application et un `docker-compose.yml` ; variables d'environnement séparées.
3. Contrôles en local par une seule commande : types, lint, tests, secrets (gitleaks) ; enregistrement Git refusé si rouge.
4. Porter le design system depuis `prototype/source/` vers `apps/web` :
   - tokens CSS, motifs kticket, ktag, kroad ;
   - composants de base (`ui.tsx`) ;
   - `Spot`, `NicheArt`, `DaySky`, `Kolis` ;
   - mode sombre.
5. Mettre ce fichier à la racine (`CLAUDE.md`) et `docs/schema.sql`.
6. Installer Sentry (web, api, workers).

**Fini quand** : « Bonjour Konfirm » s'affiche avec `docker compose up`, et un enregistrement Git avec un test rouge est refusé.

---

### M1 · Comptes, organisations et rôles (7 j)
**Étapes**
1. Supabase Auth : e-mail + mot de passe (avec mot de passe oublié) **et** connexion Google. Les e-mails de Supabase Auth partent par le SMTP de Brevo. Un compte Google et un compte e-mail à la même adresse donnent le même utilisateur.
2. Tables `organisations`, `membres`, `invitations`, `perimetres_membre`, `journal_audit` ; RLS : un membre ne lit que son organisation, et son périmètre (pays, boutiques).
3. Les 6 rôles : propriétaire, administrateur, media_buyer, logistique, confirmatrice, livreur. Matrice de droits dans un module Python unique, appliquée dans l'API **et** en RLS.
4. Invitations par e-mail (lien à usage unique, expiration 7 jours).
5. Journal d'audit écrit par l'API (qui, action, objet, avant/après).
6. Écrans Équipe et Paramètres (portage).

**Tests obligatoires** : un membre de l'organisation A ne lit **aucune** ligne de B ; un livreur ne lit ni `mouvements` ni `comptes_tresorerie`.

**Fini quand** : un livreur ne voit que ses colis.

---

### M2 · Configuration du business (6 j)
**Étapes**
1. Référentiel `marches` (15 pays : devise, fuseau, indicatif, langue, villes) et `niches` (27).
2. Tables et écrans :
   - Boutiques ;
   - Marchés et coûts (actif / en pause ; livraison, refus, commission) ;
   - Agences et tarifs par pays ;
   - Transitaires ;
   - Comptes de trésorerie ;
   - Réglages (seuils, catégories de prix, objectifs).
3. Fonction `coutsPays(organisation, marche)` dans `packages/chiffres` : l'agence active remplace les tarifs du marché, et ses frais par commande s'ajoutent à la livraison.
4. Seuls les marchés actifs apparaissent dans les filtres et sur la carte ; les autres sont grisés.

**Fini quand** : les coûts saisis sont ceux qu'utilise `unitSheet` (test unitaire).

---

### M3 · Commandes Shopify et clients (12 j)
**Étapes**
0. Connexion de la boutique : bouton « Connecter ma boutique » (OAuth Shopify, app non publiée sur l'App Store). Le jeton d'accès est chiffré en base et n'est jamais renvoyé au web. Konfirm pose lui-même ses webhooks (commandes, désinstallation, plus les webhooks RGPD si Shopify les exige). Droits demandés : le strict nécessaire (commandes, produits, stock). Le webhook collé à la main reste possible en secours.
1. Route `POST /webhooks/shopify/:boutique` : vérifie la signature HMAC, refuse si elle est fausse, dédoublonne par (boutique, id Shopify) et met en file.
2. Worker « ingestion » :
   - trouve le pays (ordre de la section 3.7) et la fiche (via `ids_shopify`) ;
   - crée ou rattache le client (téléphone normalisé E.164) ;
   - crée la commande et ses lignes ;
   - envoie la commande dans `produits_inconnus` si la fiche n'est pas trouvée ;
   - planifie le premier message.
3. Import de l'historique : depuis l'API Shopify (Admin GraphQL, commandes des 12 derniers mois), par lots avec reprise, agrégé en `historique_commandes_jour`. Barre de progression dans Boutiques.
4. Écrans à porter :
   - Commandes : trajet des commandes, étiquettes, tri, actions en masse ;
   - Fiche commande : timeline, messages, notes, changement de statut manuel ;
   - Clients : score, liste noire partagée dans l'organisation.
5. `historique_statuts` est écrit à chaque changement, avec l'auteur (agent, humain, livreur, import).
6. Realtime : une nouvelle commande apparaît sans recharger la page.

**Tests** : signature fausse → 401 ; même webhook deux fois → une seule commande ; numéro mal formé → commande créée, marquée « numéro invalide » ; ID inconnu → file dédiée.

**Fini quand** : une commande apparaît en moins de 10 s avec le bon pays et le bon produit, et 12 mois d'historique sont importés sans doublon.

---

### M4 · WhatsApp : numéros et conversations (8 j)
**Étapes**
1. Interface `WhatsAppAdapter` (`envoyer`, `recevoir`, `statut`, `sante`) avec deux implémentations :
   - `qr` : WAHA garde la session (volume Docker), Konfirm ne stocke que son nom ; reconnexion automatique ;
   - `cloud` : API Meta, webhooks.
2. Choix du numéro selon la boutique et le pays (`numeros_whatsapp.boutiques`, `.marches`).
3. File d'envoi :
   - plafond par jour ;
   - délais aléatoires entre messages ;
   - montée en charge progressive des nouveaux numéros ;
   - clé d'idempotence ;
   - reprise sur erreur.
4. Réception de texte, boutons, vocaux (transcrits) et positions GPS ; « STOP » arrête tout pour ce client.
5. Écrans WhatsApp (numéros, QR, santé) et Conversations (boîte commune, reprise en main par un humain, notes).

**Tests** : coupure réseau en cours d'envoi → aucun doublon ; STOP → plus aucun envoi.

**Fini quand** : la réponse « Je confirme » fait passer la commande en Confirmée.

---

### M5 · Agent IA de confirmation (10 j)
**Étapes**
1. Adaptateur Anthropic :
   - prompt système versionné, avec le ton de la marque (chaleureux, pro ou direct) ;
   - sortie JSON stricte `{intent, statut, confiance, reponse, motif, escalade}`.
2. Actions permises à l'agent : changer le statut parmi {confirmee, annulee, reportee, liste_attente, discussion, a_traiter}, répondre, planifier une relance. **Rien d'autre.**
3. Si confiance < seuil (réglable) : la commande passe en `a_traiter`, sans réponse automatique.
4. Produit en test : message de réservation au lieu de la confirmation ; le client passe en liste d'attente.
5. Plafond de dépense par organisation et par jour ; au-delà, toute nouvelle commande passe en `a_traiter`.
6. Page « Tester l'agent » ; jeu de 200 réponses réelles, évaluation automatique à chaque changement de prompt.
7. Garde-fous contre l'injection : les messages clients sont des données ; on ignore toute instruction qu'ils contiennent.

**Fini quand** : la justesse est ≥ 90 % sur le jeu de test (objectif à confirmer).

---

### M6 · Relances et récupération (7 j)
**Étapes**
1. `scenarios_relance` : déclencheur → étapes (délai, canal, modèle) → règles d'arrêt (réponse, STOP, 3 relances, plafond par jour).
2. Worker de relances : chaque minute, il envoie ce qui est dû **à l'heure locale du marché**, en respectant les heures calmes.
3. Scénarios V1 :
   - pas de réponse ;
   - reportée (au jour et à l'heure demandés) ;
   - veille de livraison ;
   - absent ou refus à la porte (nouvelle date) ;
   - retour en stock (liste d'attente) ;
4. Raisons de perte ; tableau « argent récupéré » (commandes récupérées × montant, et leur taux de livraison).
5. Écran Relances WhatsApp.

**Peut glisser après l'ouverture** : contre-offres dans la marge, test A/B des messages, notes vocales en langues locales.

**Fini quand** : une relance part à la bonne heure locale, jamais deux fois, et s'arrête sur STOP.

---

### M7 · Livraisons, agences et espace livreur (8 j) — **bloqué tant que l'organisation des agences n'est pas précisée**
**Étapes**
1. Lots de commandes confirmées par agence et par pays ; export CSV au format de l'agence.
2. Affectation à une agence ou à un livreur maison.
3. Espace livreur (route mobile) : colis du jour, boutons Livré / Refusé / Reporté, montant encaissé, mode hors ligne simple.
4. Import « message du livreur » : texte collé ou fichier .csv / .txt → l'IA associe chaque ligne à une commande et propose un statut → un humain valide ligne par ligne → application.
5. Service `livrerCommande` (une transaction) : statut, `livree_le`, stock − unités, chez l'agence + montant − frais, agrégats. Service inverse pour annuler.
6. Statistiques par agence (taux de livraison, délai de reversement).

**Fini quand** : un colis « Livré » met à jour le CA livré de la bonne semaine, le stock du pays et l'argent chez l'agence, et l'annulation remet tout en place.

---

### M8 · Produits, tests et catalogue (9 j)
**Étapes**
1. Tables `produits` (niche obligatoire), `fiches_boutique_marche`, `ids_shopify`, `tests`, `commandes_test_manuelles`, `liste_attente`.
2. Formulaire de test (portage de Tests.tsx), avec la fiche de rentabilité estimée par marché (`unitSheet`).
3. Mise à jour d'un test : pub dépensée (crée un mouvement « Pub testing »), leads, note ; conclusion → Push to catalog ou rejet (liste d'attente prévenue).
4. Win rate et analyses : global, boutique, marché, niche, catégorie de prix, mois par mois.
5. Catalogue en cartes ou en lignes (choix mémorisé), page produit complète, matrices produit × pays et niches × pays.
6. Illustration de la niche en vignette quand il n'y a pas de photo.

**Tests** : une commande de test ne change aucun taux ; le win rate compte un produit une fois par groupe.

**Fini quand** : un produit va du test au catalogue avec la bonne fiche.

---

### M9 · Stock et expéditions (7 j)
**Étapes**
1. Service `creerExpedition` : mouvement « Coût d'achat stock » sur le compte payeur ; arrivée prévue = 3 j + délai du transitaire.
2. Service `receptionner` : transit recalculé sur le poids réel, mouvement « Coût de transit », `mouvements_stock` + unités saines, fiche En vente, liste d'attente prévenue.
3. Stock disponible = somme de `mouvements_stock` (vue) ; il ne doit jamais devenir négatif (contrainte + test).
4. Statuts À recommander et En rupture ; retards calculés chaque nuit.
5. Synchronisation du stock disponible vers la boutique (API Shopify, toutes les 5 min, par produit lié). La réservation des produits en test ou en rupture reste faite par l'agent sur WhatsApp.
6. Écrans Stock, Achats et expéditions (cartes et lignes), Planificateur de réappro.

**Fini quand** : une réception met à jour le stock et la trésorerie une seule fois, et un retard s'affiche tout seul.

---

### M10 · Moteur de chiffres (6 j)
**Étapes**
1. `packages/chiffres` : toutes les formules de la section 3, en fonctions pures typées.
2. Vue matérialisée `agregats_jour` (fiche × jour) rafraîchie par déclencheur ou par le worker à chaque changement de commande ; recalcul complet la nuit avec comparaison (alerte s'il y a un écart).
3. Vues `v_*` paramétrées par période, boutiques, marchés et niches.
4. Jeu de 50 commandes calculées à la main, en fixture ; tests qui comparent chaque écran (via l'API) à ces valeurs.

**Fini quand** : tableau de bord, finances, par pays et rentabilité par produit donnent exactement les mêmes chiffres sur la fixture.

---

### M11 · Finances et saisie de la semaine (10 j)
**Étapes**
1. `comptes_tresorerie`, `categories`, `mouvements` (montant signé, source auto ou saisie, références) ; soldes en vue.
2. **Saisie de la semaine** :
   - pub par fiche × boutique × pays + compte ;
   - frais (« Reprendre la semaine d'avant ») ;
   - reversements des agences (montant reçu + frais gardés) ;
   - chaque saisie crée ses mouvements dans la même transaction.
3. Écrans à porter :
   - Vue d'ensemble (Santé financière) ;
   - Rentabilité par produit ;
   - Entrées et sorties ;
   - Comptes ;
   - Comment l'argent bouge, avec les contrôles de cohérence.
4. Rappel du mercredi et alerte « pub non saisie ».

**Fini quand** : une vraie semaine colle au tableur d'Idriss, au franc près.

---

### M12 · Pilotage et analyses (10 j)
**Étapes**
1. Barre de filtres : période, boutiques, marchés, niches (avec illustrations). Elle est partagée par tous les écrans et l'URL la garde.
2. Écrans à porter :
   - Tableau de bord (Santé financière en premier) ;
   - Statistiques des commandes ;
   - Par pays (carte d'Afrique, récap du marché) ;
   - Rapport de la semaine (message à coller dans WhatsApp, CSV) ;
   - Santé du business ;
   - Publicité et fatigue ;
   - Performance, Créas et produits (UTM) ;
   - Prévisions et objectifs (paliers Lancé 1 M → Légende 100 M).
3. Statistiques des commandes, avec les vraies données (historique + commandes) :
   - courbe sur 12 mois, avec les bandes de saison ;
   - saisonnalité des niches (section 3.2) ;
   - carte de chaleur 7 × 24 à l'heure locale ;
   - vitesse de vente et valeurs sûres.

**Fini quand** : chaque écran suit les 4 filtres, et la prévision faite 2 mois plus tôt tombe à ±20 % du réel.

---

### M13 · Ta journée, Tableau des actions, copilote (8 j)
**Étapes**
1. Worker « décisions » toutes les 15 min → `decisions_jour` (section 3.6) ; `actions_suivi` garde l'ancienneté, les reports et la colonne.
2. Ta journée (portage de Today.tsx) :
   - ciel selon l'heure locale de l'organisation ;
   - tournée du jour ;
   - cartes illustrées ;
   - maillon faible ;
   - paliers et 3 chemins ;
   - régularité.
3. Tableau des actions (portage d'ActionsBoard.tsx), avec les 6 règles anti-empilement **côté serveur** (pas seulement dans le navigateur).
4. Copilote WhatsApp :
   - réglages (heure, jours, seuil, destinataires par rôle) ;
   - envoi du matin ;
   - réponses « 1 / 2 / 3 » (détail) et « Fait » (coche la décision) ;
   - rappel du mercredi ;
   - alertes en direct (découvert, rupture, pub > 2 × CPA max, numéro déconnecté).

**Fini quand** : une décision cochée sur WhatsApp, dans Ta journée ou dans le tableau a le même statut partout.

---

### M14 · Kolis, l'assistant (5 j)
**Étapes**
1. Bouton flottant sur toutes les pages, fenêtre de chat (portage d'Assistant.tsx et kolis.tsx).
2. Persona (prompt système) : coach e-commerce COD pour l'Afrique francophone, comme un grand frère du métier ; il tutoie, il est direct et il donne des exemples en F CFA.
3. Outils en **lecture seule** :
   - chiffres de la période ;
   - comparaison de périodes ;
   - liste des marchés ;
   - créas ;
   - décisions du jour ;
   - maillon faible.
4. Il reçoit le contexte de l'écran ouvert (filtres compris).
5. Une seule action d'écriture : statuts depuis un message de livreur, **toujours** proposés puis validés par l'utilisateur.
6. Plafond de dépense ; historique dans `conversations_assistant`.

**Fini quand** : Kolis cite les mêmes chiffres que l'écran ouvert et ne modifie jamais rien sans validation.

---

### M15 · Supprimé le 20 déc.
Pas d'app Shopify publique. La connexion de la boutique est dans M3, la synchro du stock dans M9 ; le reste est en phase 2 (section 10.3).

---

### M16 · Abonnements, site et prise en main (7 j)
**Étapes**
1. Site vitrine (tarifs, inscription), dans la même DA.
2. Forfaits Starter, Pro, Scale et Business (prix à fixer), avec leurs limites (boutiques, numéros, commandes par mois).
3. Paiement par Chariow (carte et Mobile Money) ; webhooks ; paiement refusé → accès en lecture seule, puis coupé.
4. Assistant de démarrage :
   - cocher les marchés ;
   - connecter les boutiques ;
   - brancher WhatsApp ;
   - renseigner les coûts, les agences et les transitaires ;
   - lancer l'import de l'historique.
5. Aide : tutoriel en 5 phases, guide des écrans, lexique, guide pas à pas (portage de Help.tsx et data/help.ts).
6. CGU, CGV et politique de confidentialité (fournies par Idriss).

**Fini quand** : un inconnu s'inscrit avec une carte de test et a un espace prêt en 10 minutes.

---

### M17 · Bêta, audit et lancement (10 j)
**Étapes**
1. Bêta avec 3 à 5 boutiques réelles ; canal de retours ; corrections.
2. Audit complet par Codex : sécurité, RLS, idempotence, calculs.
3. Test de charge : 1 000 commandes d'un coup, sans perte ni doublon.
4. Sauvegardes et exercice de restauration ; alertes ; retour arrière en un clic.
5. Vidéos courtes d'aide.

**Fini quand** : 2 semaines de bêta sans incident bloquant. Alors on ouvre.

---

## 9. Processus de livraison

### 9.1 Modèle de demande de fusion
```
## Module et fonction
M3 · Webhook Shopify

## Ce qui change
- …

## Règles métier touchées (section 3)
- 3.7 Pays d'une commande → test `test_pays.py`

## Migrations
- 0007_commandes.sql (réversible : oui/non)

## Tests
- unitaires : …  intégration : …  e2e : …

## Captures (si écran)
## Points à vérifier par Codex
```

### 9.2 Grille d'audit Codex (chaque fusion)
- Aucune lecture possible entre organisations (RLS + API).
- Aucun secret, aucun téléphone complet dans les logs.
- Idempotence des webhooks, des envois et des tâches.
- Aucune formule hors de `packages/chiffres`.
- Chaque effet d'argent ou de stock passe par un service unique et une transaction.
- L'IA ne fait que les actions permises ; sa dépense est plafonnée.
- Les tests couvrent les règles de la section 3 qui sont touchées.
- DA respectée : aucun bord coloré latéral, aucune pastille générique.

### 9.3 Définition de « fini » pour une fonction
1. Le code est fusionné et `make verifier` est au vert.
2. Les tests couvrent les règles métier touchées.
3. L'écran est conforme au prototype, en clair, en sombre et sur mobile.
4. Idriss a recetté sur la version d'essai.
5. L'aide (guide des écrans, lexique) est à jour si l'écran est nouveau.

### 9.4 Mise en production
- Migrations SQL versionnées, appliquées d'abord en test.
- Images Docker `prod` construites (`make images`) et livrées après une recette manuelle sur l'environnement de test.
- Retour arrière : image Docker précédente, plus des migrations réversibles ou compensées.

---

## 10. Publication et après

### 10.1 Avant l'ouverture
- [ ] Vérification d'entreprise Meta obtenue ; numéros sur l'API officielle, ou plan de secours sur QR.
- [ ] Accès aux données clients accordé par Shopify, et accès à plus de 60 jours de commandes pour l'import de l'historique.
- [ ] CGU, CGV, confidentialité, mentions légales.
- [ ] Paiements Chariow en mode production.
- [ ] Monitoring (Sentry, alertes de files bloquées, coût IA par jour).
- [ ] Sauvegarde restaurée avec succès au moins une fois.

### 10.2 Indicateurs à suivre après l'ouverture
- délai du premier message ;
- taux de confirmation et de livraison par organisation ;
- justesse de l'agent (échantillon revu chaque semaine) ;
- coût IA par commande ;
- régularité de la saisie de la pub ;
- usage de Ta journée.

### 10.3 Phase 2 (ne pas développer en V1)
- **Appels IA**, forfait Business :
  - WhatsApp Calling d'abord : environ 77 F pour un appel de 1 min 30, avec l'autorisation du client obligatoire ;
  - ElevenLabs pour la voix ;
  - téléphone par un agrégateur local en secours (Twilio coûte environ 690 F pour le même appel en Côte d'Ivoire).
- Import CSV de la pub Facebook, avec une convention de nommage des campagnes.
- Rapprochement des reversements commande par commande.
- Taux de change automatiques.
- API des 3PL.
- Transferts de stock entre pays ; stock réservé ou physique ; pertes et péremption.
- Saisie de la pub et des reversements par capture d'écran, lue par l'IA.
- Menu en 5 espaces.
- Contre-offres dans la marge, test A/B des messages, notes vocales en langues locales.
- Lecture des fichiers Excel ou PDF des agences.
- Commandes incomplètes et formulaires abandonnés (selon ce que l'app formulaire COD du client permet de récupérer ; les paniers abandonnés de la caisse Shopify se lisent par l'API).
- Événements « confirmée » et « livrée » envoyés à Meta (API Conversions), avec la vraie valeur et le téléphone haché.

---

## 11. Points ouverts — ne pas trancher seul
| Sujet | Défaut provisoire | Qui tranche |
|---|---|---|
| Organisation agences / livreurs maison par pays | — (M7 bloqué) | Idriss |
| Prix des forfaits | — | Idriss |
| Justesse visée de l'agent | 90 % | Idriss |
| Semaine mer → mar pour tous, ou réglable | mer → mar, réglable par organisation | Idriss |
| Taux de change (MA, KE, CD, ZM, GN) | taux fixe saisi | Idriss + dev |
| Stockage et frais mensuels des agences dans le bénéfice | affichés, non déduits | Idriss |
| Poids des 7 volets du score de santé | égaux | Idriss |
| Nom et mascotte de l'assistant | Kolis | Idriss |
| Fournisseur de transcription | ElevenLabs, modèle Scribe (tranché le 31 déc., voir section 2) | Dev |

---

## 12. Lexique (métier ↔ code)
| Métier | Code | Définition |
|---|---|---|
| Fiche boutique × marché | `fiche`, `fiches_boutique_marche` | Un produit vendu sur une boutique dans un pays |
| Commande de test | `commandes.en_test` | Commande sur un produit en test : exclue des taux |
| Livrée = payée | — | Le CA compte à la livraison ; l'argent est chez l'agence jusqu'au reversement |
| Chez l'agence | `v_chez_agences` | Encaissé chez les clients, pas encore reversé |
| Saisie de la semaine | `depenses_pub_hebdo`, frais, `reversements_agences` | Le rituel du mercredi |
| Maillon faible | `computeBrief.ranked[0]` | L'étape la plus coûteuse de la chaîne pub → confirmation → livraison → encaissement → stock |
| Paliers | `PALIERS` | Lancé 1 M, Rentable 3 M, Solide 5 M, Scale 10 M, Leader 25 M, Empire 50 M, Légende 100 M de bénéfice par mois |
| Tournée du jour | — | Une route avec un point par décision ; le livreur avance à chaque décision cochée |
| Valeur sûre | `valeurSure()` | Section 3.2 |
| Kolis | `apps/web/assistant` | L'assistant IA, mascotte colis |
| Win rate | `winRate()` | Section 3.2 |
