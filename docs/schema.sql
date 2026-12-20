-- =====================================================================
-- Konfirm — schéma de départ de la base (Postgres / Supabase)
-- Version du 9 décembre 2026. 68 tables, 10 domaines.
-- Principes : on stocke les FAITS, on CALCULE les chiffres (vues v_*).
-- Montants en entiers F CFA (bigint). Dates en timestamptz (UTC).
-- Toute table métier porte organisation_id + règle RLS (voir fin du fichier).
-- Point de départ à affiner par module : chaque changement passe par une migration versionnée.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Types énumérés ----------
create type role_membre as enum ('proprietaire','administrateur','media_buyer','logistique','confirmatrice','livreur');
create type statut_commande as enum ('nouvelle','contactee','discussion','a_traiter','confirmee','reportee','liste_attente','injoignable','annulee','envoyee','en_livraison','livree','refusee');
create type statut_fiche as enum ('test','valide','a_commander','transit','vente','pause','arrete');
create type phase_produit as enum ('test','catalogue','rejete');
create type verdict_test as enum ('cours','prolonge','valide','rejete');
create type mode_transport as enum ('avion','bateau');
create type type_compte as enum ('mobile_money','banque');
create type sens_mouvement as enum ('entree','sortie','virement');
create type source_donnee as enum ('auto','saisie','import','agent');
create type mode_whatsapp as enum ('qr','cloud');
create type auteur_message as enum ('client','agent','humain','systeme');
create type colonne_action as enum ('afaire','encours','plustard','fait');
create type urgence as enum ('urgent','important','normal');

-- =====================================================================
-- 1. COMPTES ET ÉQUIPE (8)
-- =====================================================================
create table organisations (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  forfait text not null default 'starter',
  fuseau text not null default 'Africa/Abidjan',
  debut_semaine smallint not null default 3,              -- 3 = mercredi
  devise_affichage text not null default 'XOF',
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);
-- utilisateurs : table auth.users de Supabase ; profil applicatif ci-dessous
create table utilisateurs (
  id uuid primary key,                                     -- = auth.users.id
  email text not null unique,
  nom text,
  langue text not null default 'fr',
  cree_le timestamptz not null default now()
);
create table membres (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  utilisateur_id uuid not null references utilisateurs(id),
  role role_membre not null,
  initiales text,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (organisation_id, utilisateur_id)
);
create table invitations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  email text not null,
  role role_membre not null,
  jeton_hash text not null,
  expire_le timestamptz not null,
  acceptee_le timestamptz,
  cree_par uuid references membres(id),
  cree_le timestamptz not null default now()
);
create table perimetres_membre (                           -- vide = tout le périmètre
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid not null references membres(id) on delete cascade,
  boutique_id uuid,                                        -- FK ajoutée après boutiques
  marche text,
  check (boutique_id is not null or marche is not null)
);
create table journal_audit (
  id bigserial primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid references membres(id),
  acteur text not null default 'humain',                   -- humain | agent | systeme | livreur
  action text not null,
  objet_type text not null,
  objet_id uuid,
  avant jsonb,
  apres jsonb,
  cree_le timestamptz not null default now()
);
create table abonnements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  forfait text not null,
  statut text not null,                                    -- essai | actif | impaye | annule
  fournisseur text not null,                               -- stripe | cinetpay | fedapay | shopify
  ref_fournisseur text,
  prochaine_echeance timestamptz,
  cree_le timestamptz not null default now()
);
create table factures (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  abonnement_id uuid references abonnements(id),
  montant bigint not null,
  devise text not null default 'XOF',
  periode_debut date, periode_fin date,
  statut text not null,
  lien text,
  cree_le timestamptz not null default now()
);

-- =====================================================================
-- 2. CONFIGURATION (9)
-- =====================================================================
create table marches (                                     -- référentiel par organisation
  organisation_id uuid not null references organisations(id) on delete cascade,
  code text not null,                                      -- CI, SN, CM, MA…
  nom text not null,
  actif boolean not null default true,
  langue text not null default 'fr',
  devise text not null default 'XOF',
  taux_vers_xof numeric(14,6) not null default 1,          -- point ouvert : taux fixe saisi
  fuseau text not null,
  indicatif text not null,
  villes text[] not null default '{}',
  primary key (organisation_id, code)
);
create table couts_marche (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  marche text not null,
  livraison bigint not null default 0,                     -- par commande livrée
  colis_refuse bigint not null default 0,                  -- coût d'un retour
  commission_pct numeric(5,2) not null default 0,          -- % de l'encaissé
  valide_depuis date not null default current_date,
  foreign key (organisation_id, marche) references marches(organisation_id, code)
);
create table boutiques (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  initiales text,
  domaine_shopify text not null,
  marches text[] not null default '{}',
  secret_webhook_chiffre text,                             -- webhook manuel
  jeton_app_chiffre text,                                  -- app Konfirm COD
  mode text not null default 'webhook',                    -- webhook | app
  connectee_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (organisation_id, domaine_shopify)
);
alter table perimetres_membre add foreign key (boutique_id) references boutiques(id) on delete cascade;
create table agences (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  type text not null default 'agence',                     -- agence | equipe (livreurs maison) — organisation à préciser
  contact text,
  delai_reversement_jours int not null default 7,
  stockage_par_unite_mois bigint not null default 0,
  active boolean not null default true,
  cree_le timestamptz not null default now()
);
create table agence_tarifs_pays (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  agence_id uuid not null references agences(id) on delete cascade,
  marche text not null,
  livraison bigint not null,
  colis_refuse bigint not null,
  commission_pct numeric(5,2) not null default 0,
  unique (agence_id, marche)
);
create table agence_frais (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  agence_id uuid not null references agences(id) on delete cascade,
  libelle text not null,
  montant bigint not null,
  par text not null check (par in ('commande','mois'))
);
create table transitaires (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  pays_depart text not null,
  contact text,
  marches text[] not null default '{}',
  avion_prix_kg bigint, avion_jours int,
  bateau_prix_cbm bigint, bateau_jours int,
  note text,
  cree_le timestamptz not null default now()
);
create table reglages (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  seuil_low bigint not null default 15000,
  seuil_middle bigint not null default 29900,
  couverture_reappro_semaines numeric(4,1) not null default 3,
  jours_preparation int not null default 3,
  objectif_confirmation numeric(4,1) not null default 75,
  objectif_livraison numeric(4,1) not null default 65,
  seuil_confiance_agent numeric(3,2) not null default 0.75,
  depense_ia_max_jour bigint not null default 5000
);
create table niches (                                      -- référentiel global (27)
  id smallint primary key,
  nom text not null unique,
  illustration text not null,                              -- clé du composant NicheArt
  teinte smallint not null
);

-- =====================================================================
-- 3. PRODUITS ET TESTS (8)
-- =====================================================================
create table produits (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  niche_id smallint not null references niches(id),
  photo_url text,
  prix_achat bigint not null,
  fournisseur text,
  pays_achat text,
  poids_kg numeric(8,3),
  volume_cbm numeric(10,5),
  transport_prevu mode_transport not null default 'avion',
  phase phase_produit not null default 'test',
  cree_le timestamptz not null default now()
);
create table fiches_boutique_marche (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  produit_id uuid not null references produits(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  marche text not null,
  prix_vente bigint not null,
  url text,
  statut statut_fiche not null default 'test',
  depuis timestamptz not null default now(),
  unique (boutique_id, produit_id, marche)
);
create table ids_shopify (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  fiche_id uuid not null references fiches_boutique_marche(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  produit_shopify text not null,
  variante_shopify text,
  unique (boutique_id, produit_shopify, variante_shopify)
);
create table tests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  fiche_id uuid not null references fiches_boutique_marche(id) on delete cascade,
  debut timestamptz not null default now(),
  budget bigint not null default 0,
  leads_facebook int,
  note text,
  verdict verdict_test not null default 'cours',
  conclu_le timestamptz,
  pousse_catalogue_le timestamptz
  -- la pub dépensée = somme des mouvements « Pub testing » liés (pas de colonne en double)
);
create table commandes_test_manuelles (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  test_id uuid not null references tests(id) on delete cascade,
  jour date not null,
  nombre int not null check (nombre >= 0)
);
create table fiches_vente (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  produit_id uuid not null references produits(id) on delete cascade,
  arguments text[] not null default '{}',
  objections jsonb not null default '[]',                 -- [{objection, reponse}]
  remise_max bigint not null default 0
);
create table mediatheque (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  produit_id uuid not null references produits(id) on delete cascade,
  type text not null check (type in ('video','photo','avis')),
  url text not null,
  legende text
);
-- liste_attente : déclarée après commandes et clients

-- =====================================================================
-- 4. COMMANDES ET CLIENTS (9)
-- =====================================================================
create table clients (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  telephone text not null,                                 -- E.164
  nom text,
  villes text[] not null default '{}',
  score_risque smallint not null default 0,
  liste_noire boolean not null default false,
  sans_whatsapp boolean not null default false,
  stop boolean not null default false,                     -- a écrit STOP
  cree_le timestamptz not null default now(),
  unique (organisation_id, telephone)
);
create table commandes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  boutique_id uuid not null references boutiques(id),
  shopify_id text not null,
  numero text,
  fiche_id uuid references fiches_boutique_marche(id),    -- null tant que le produit est inconnu
  marche text not null,
  client_id uuid not null references clients(id),
  adresse text, ville text,
  unites int not null default 1 check (unites > 0),
  montant bigint not null,                                 -- encaissé attendu (réel à la livraison)
  montant_local bigint, devise text, taux numeric(14,6),
  statut statut_commande not null default 'nouvelle',
  motif text,
  en_test boolean not null default false,
  recue_le timestamptz not null,
  livree_le timestamptz,
  agence_id uuid references agences(id),
  livreur_id uuid,                                         -- FK après livreurs
  lot_id uuid,                                             -- FK après lots_livraison
  assignee_id uuid references membres(id),
  utm_source text, utm_campaign text, crea text,
  risque smallint not null default 0,
  relances int not null default 0,
  reprise_en_main boolean not null default false,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (boutique_id, shopify_id)                         -- idempotence du webhook
);
create index on commandes (organisation_id, recue_le);
create index on commandes (organisation_id, livree_le) where livree_le is not null;
create index on commandes (organisation_id, statut);
create table lignes_commande (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  commande_id uuid not null references commandes(id) on delete cascade,
  produit_shopify text, variante_shopify text,
  titre text,
  unites int not null,
  prix_unitaire bigint not null,
  offre text
);
create table historique_statuts (
  id bigserial primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  commande_id uuid not null references commandes(id) on delete cascade,
  ancien statut_commande,
  nouveau statut_commande not null,
  par text not null,                                       -- agent | humain | livreur | import | systeme
  membre_id uuid references membres(id),
  note text,
  cree_le timestamptz not null default now()
);
create table notes_commande (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  commande_id uuid not null references commandes(id) on delete cascade,
  texte text not null,
  auteur_id uuid references membres(id),
  cree_le timestamptz not null default now()
);
create table produits_inconnus (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  produit_shopify text not null,
  titre text,
  vu_la_premiere_fois timestamptz not null default now(),
  commandes int not null default 1,
  unique (boutique_id, produit_shopify)
);
create table commandes_incompletes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  telephone text not null,
  fiche_id uuid references fiches_boutique_marche(id),
  etape text,
  recuperee_commande_id uuid references commandes(id),
  cree_le timestamptz not null default now()
);
create table imports_shopify (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  du date not null, au date not null,
  etat text not null default 'en_attente',                 -- en_attente | en_cours | fini | erreur
  curseur text,                                            -- reprise
  lignes int not null default 0,
  erreur text,
  cree_le timestamptz not null default now()
);
create table historique_commandes_jour (                   -- historique importé, déjà agrégé
  organisation_id uuid not null references organisations(id) on delete cascade,
  fiche_id uuid not null references fiches_boutique_marche(id) on delete cascade,
  jour date not null,
  commandes int not null,
  primary key (fiche_id, jour)
);
create table liste_attente (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  client_id uuid not null references clients(id),
  fiche_id uuid not null references fiches_boutique_marche(id),
  commande_origine_id uuid references commandes(id),
  previent_le timestamptz,
  issue text,                                              -- commandee | annulee | sans_reponse
  cree_le timestamptz not null default now()
);

-- =====================================================================
-- 5. WHATSAPP, AGENT ET RELANCES (11)
-- =====================================================================
create table numeros_whatsapp (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  libelle text not null,
  numero text not null,
  mode mode_whatsapp not null default 'qr',
  statut text not null default 'en_attente',               -- connecte | deconnecte | en_attente | pause
  boutiques uuid[] not null default '{}',
  marches text[] not null default '{}',
  plafond_jour int not null default 250,
  delai_min_s int not null default 20, delai_max_s int not null default 90,
  montee_en_charge_jour int not null default 1,
  sante smallint not null default 100,
  session_chiffree bytea,                                  -- mode qr
  ref_cloud text,                                          -- phone_number_id (mode cloud)
  connecte_le timestamptz,
  unique (organisation_id, numero)
);
create table conversations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  client_id uuid not null references clients(id),
  numero_id uuid not null references numeros_whatsapp(id),
  commande_id uuid references commandes(id),
  reprise_en_main boolean not null default false,
  non_lu boolean not null default false,
  dernier_message_le timestamptz
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  auteur auteur_message not null,
  type text not null default 'texte',                      -- texte | bouton | vocal | position | modele
  contenu text,
  boutons text[],
  transcription text,
  latitude numeric(9,6), longitude numeric(9,6),
  statut_envoi text,                                       -- en_file | envoye | lu | echec
  ref_externe text,
  cle_idempotence text unique,
  cree_le timestamptz not null default now()
);
create table file_envoi (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  message_id uuid not null references messages(id) on delete cascade,
  numero_id uuid not null references numeros_whatsapp(id),
  envoyer_apres timestamptz not null,
  essais int not null default 0,
  verrou_jusqua timestamptz,
  derniere_erreur text
);
create table reglages_agent (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  ton text not null default 'chaleureux',
  actions_permises text[] not null default '{confirmee,annulee,reportee,liste_attente,discussion,a_traiter}',
  version_prompt text not null default 'v1'
);
create table classifications (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  message_id uuid not null references messages(id) on delete cascade,
  intention text not null,
  statut_propose statut_commande,
  confiance numeric(3,2) not null,
  motif text,
  escalade boolean not null default false,
  modele text not null,
  cout bigint not null default 0,                          -- en F, pour le plafond
  cree_le timestamptz not null default now()
);
create table jeu_evaluation (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references organisations(id) on delete cascade,  -- null = jeu global
  message text not null,
  contexte jsonb,
  intention_attendue text not null,
  statut_attendu statut_commande
);
create table scenarios_relance (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  declencheur text not null,                               -- pas_reponse | reportee | veille_livraison | absent | retour_stock | incomplete
  etapes jsonb not null,                                   -- [{delai_minutes, canal, modele_id}]
  arret jsonb not null default '{"reponse":true,"stop":true,"max":3}',
  actif boolean not null default true
);
create table relances_planifiees (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  commande_id uuid not null references commandes(id) on delete cascade,
  scenario_id uuid not null references scenarios_relance(id),
  etape smallint not null,
  prevue_a timestamptz not null,                           -- calculée à l'heure locale du marché
  envoyee_le timestamptz,
  annulee_le timestamptz,
  unique (commande_id, scenario_id, etape)                 -- jamais deux fois
);
create table modeles_message (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  langue text not null default 'fr',
  usage text not null,
  texte text not null,
  approuve_meta boolean not null default false,
  nom_meta text
);
create table raisons_perte (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  commande_id uuid not null references commandes(id) on delete cascade,
  raison text not null,
  source source_donnee not null default 'agent',
  cree_le timestamptz not null default now()
);

-- =====================================================================
-- 6. LIVRAISONS (3)
-- =====================================================================
create table livreurs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid references membres(id),
  agence_id uuid references agences(id),
  marche text not null,
  nom text not null,
  telephone text
);
alter table commandes add foreign key (livreur_id) references livreurs(id);
create table lots_livraison (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  agence_id uuid references agences(id),
  marche text not null,
  exporte_le timestamptz,
  cree_le timestamptz not null default now()
);
alter table commandes add foreign key (lot_id) references lots_livraison(id);
create table imports_livreur (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  texte text, fichier_url text,
  propositions jsonb,                                      -- [{commande_id, statut, montant, confiance}]
  valide_par uuid references membres(id),
  valide_le timestamptz,
  cree_le timestamptz not null default now()
);

-- =====================================================================
-- 7. STOCK ET EXPÉDITIONS (3)
-- =====================================================================
create table expeditions (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  produit_id uuid not null references produits(id),
  pays_depart text not null,
  marche text not null,
  transport mode_transport not null,
  transitaire_id uuid references transitaires(id),
  unites int not null check (unites > 0),
  prix_unitaire bigint not null,
  poids_estime_kg numeric(10,3),
  transit_estime bigint,
  compte_payeur_id uuid not null,                          -- FK après comptes_tresorerie
  cree_le timestamptz not null default now(),
  arrivee_prevue date not null
);
create table receptions (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  expedition_id uuid not null unique references expeditions(id),   -- une seule réception
  unites_recues int not null,
  unites_defectueuses int not null default 0,
  poids_reel_kg numeric(10,3),
  transit_reel bigint not null,
  compte_payeur_id uuid not null,
  recue_le timestamptz not null default now()
);
create table mouvements_stock (
  id bigserial primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  produit_id uuid not null references produits(id),
  marche text not null,
  quantite int not null,                                   -- + entrée / − sortie
  raison text not null,                                    -- reception | livraison | retour | ajustement | annulation
  reference_type text, reference_id uuid,
  cree_le timestamptz not null default now()
);

-- =====================================================================
-- 8. ARGENT (6)
-- =====================================================================
create table comptes_tresorerie (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  marche text not null,
  type type_compte not null,
  nom text not null,
  solde_ouverture bigint not null default 0,
  defaut_payer boolean not null default false,
  defaut_recevoir boolean not null default false,
  ferme boolean not null default false
);
alter table expeditions add foreign key (compte_payeur_id) references comptes_tresorerie(id);
alter table receptions add foreign key (compte_payeur_id) references comptes_tresorerie(id);
create table categories (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references organisations(id) on delete cascade,  -- null = catégorie système
  sens sens_mouvement not null,
  code text,                                               -- pub_evergreen, pub_testing, livraison, creas_evergreen, creas_testing, shopify, achat_stock, transit, divers, reversement, apport, remboursement, autre
  nom text not null
);
create table mouvements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  compte_id uuid not null references comptes_tresorerie(id),
  date timestamptz not null,
  montant bigint not null,                                 -- signé : + entrée, − sortie
  categorie_id uuid not null references categories(id),
  libelle text,
  produit_id uuid references produits(id),
  fiche_id uuid references fiches_boutique_marche(id),
  test_id uuid references tests(id),
  expedition_id uuid references expeditions(id),
  semaine date,                                            -- mercredi de début, pour la pub
  virement_id uuid,                                        -- relie les deux jambes d'un virement
  source source_donnee not null,
  reference_type text, reference_id uuid,
  annule_par uuid references mouvements(id),               -- jamais de suppression physique
  cree_par uuid references membres(id),
  cree_le timestamptz not null default now()
);
create index on mouvements (organisation_id, date);
create table depenses_pub_hebdo (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  fiche_id uuid not null references fiches_boutique_marche(id),
  semaine date not null,                                   -- mercredi de début
  montant bigint not null check (montant >= 0),
  leads_facebook int,
  compte_id uuid not null references comptes_tresorerie(id),
  mouvement_id uuid references mouvements(id),
  unique (fiche_id, semaine)
);
create table reversements_agences (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  agence_id uuid not null references agences(id),
  marche text not null,
  montant_recu bigint not null,
  frais_gardes bigint not null default 0,
  date date not null,
  compte_id uuid not null references comptes_tresorerie(id),
  mouvement_id uuid references mouvements(id)
);
create table objectifs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  mois date not null,
  benefice_vise bigint,
  ca_vise_par_pays jsonb not null default '{}',
  unique (organisation_id, mois)
);

-- =====================================================================
-- 9-10. PILOTAGE, ACTIONS, ASSISTANT (11)
-- =====================================================================
-- agregats_jour : vue matérialisée (voir plus bas), comptée parmi les 68.
create table decisions_jour (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  cle text not null,                                       -- stable d'un jour à l'autre : 'pub-<fiche>', 'stock-<produit>-<marche>'…
  type text not null,                                      -- pub | crea | reversement | stock | humain | saisie | reception | decouvert | test
  titre text not null,
  raison text not null,
  montant bigint not null default 0,
  par text not null default 'enjeu',                       -- mois | enjeu
  urgence urgence not null,
  responsable role_membre not null,
  minutes smallint not null,
  lien text not null,
  genere_le timestamptz not null default now(),
  active boolean not null default true,
  unique (organisation_id, cle)
);
create table actions_suivi (
  organisation_id uuid not null references organisations(id) on delete cascade,
  cle text not null,
  vue_premiere_fois timestamptz not null default now(),
  reports smallint not null default 0,
  dernier_report date,
  colonne colonne_action not null default 'afaire',
  fait_le timestamptz,
  primary key (organisation_id, cle)
);
create table actions_perso (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  texte text not null,
  responsable_id uuid not null references membres(id),
  colonne colonne_action not null default 'afaire',
  cree_le timestamptz not null default now(),
  gardee_le timestamptz,
  faite_le timestamptz
);
create table copilote_reglages (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  actif boolean not null default true,
  heure time not null default '07:30',
  jours smallint[] not null default '{1,2,3,4,5,6}',
  seuil bigint not null default 0,
  rappel_mercredi boolean not null default true,
  alertes boolean not null default true
);
create table copilote_destinataires (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid not null references membres(id) on delete cascade,
  type_message role_membre not null,
  actif boolean not null default true
);
create table copilote_envois (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  destinataire_id uuid not null references copilote_destinataires(id),
  contenu text not null,
  envoye_le timestamptz not null default now(),
  reponses jsonb not null default '[]'
);
create table alertes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  type text not null,
  objet_type text, objet_id uuid,
  gravite urgence not null,
  vue_le timestamptz,
  reglee_le timestamptz,
  cree_le timestamptz not null default now()
);
create table conversations_assistant (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid not null references membres(id),
  ecran text,
  filtres jsonb,
  cree_le timestamptz not null default now()
);
create table messages_assistant (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  conversation_id uuid not null references conversations_assistant(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  contenu text not null,
  outils jsonb,
  cout bigint not null default 0,
  cree_le timestamptz not null default now()
);
create table progression_aide (
  organisation_id uuid not null references organisations(id) on delete cascade,
  membre_id uuid not null references membres(id) on delete cascade,
  etape text not null,
  faite_le timestamptz not null default now(),
  primary key (membre_id, etape)
);

-- =====================================================================
-- VUES DE CALCUL (les chiffres ne sont jamais stockés)
-- =====================================================================
-- Agrégats par fiche et par jour. Reçues/confirmées datées au jour de la commande,
-- livrées/unités/CA datés au jour de la LIVRAISON. Commandes de test exclues.
create materialized view agregats_jour as
with r as (
  select organisation_id, fiche_id, (recue_le at time zone 'UTC')::date as jour,
         count(*) as recues,
         count(*) filter (where statut in ('confirmee','envoyee','en_livraison','livree','refusee')) as confirmees,
         count(*) filter (where statut = 'livree') as livrees_cohorte,
         count(*) filter (where statut = 'refusee') as refusees
  from commandes where not en_test and fiche_id is not null group by 1,2,3
), l as (
  select organisation_id, fiche_id, (livree_le at time zone 'UTC')::date as jour,
         count(*) as livrees, sum(unites) as unites, sum(montant) as ca_livre
  from commandes where not en_test and statut = 'livree' and livree_le is not null and fiche_id is not null group by 1,2,3
)
select coalesce(r.organisation_id, l.organisation_id) as organisation_id,
       coalesce(r.fiche_id, l.fiche_id) as fiche_id,
       coalesce(r.jour, l.jour) as jour,
       coalesce(r.recues,0) as recues, coalesce(r.confirmees,0) as confirmees,
       coalesce(r.livrees_cohorte,0) as livrees_cohorte, coalesce(r.refusees,0) as refusees,
       coalesce(l.livrees,0) as livrees, coalesce(l.unites,0) as unites, coalesce(l.ca_livre,0) as ca_livre
from r full join l on r.fiche_id = l.fiche_id and r.jour = l.jour;
create unique index on agregats_jour (fiche_id, jour);
-- NB : en production, le jour est calculé dans le fuseau de l'organisation (paramètre du rafraîchissement).

create view v_soldes_comptes as
select c.organisation_id, c.id as compte_id, c.marche,
       c.solde_ouverture + coalesce(sum(m.montant) filter (where m.annule_par is null), 0) as solde
from comptes_tresorerie c left join mouvements m on m.compte_id = c.id
group by c.id;

create view v_stock_disponible as
select organisation_id, produit_id, marche, sum(quantite) as disponible
from mouvements_stock group by 1,2,3;

-- Argent chez les agences : livré (− frais) − reversé (− frais gardés) − retours.
-- À compléter en M7 selon l'organisation agences / livreurs maison.

-- Les autres vues (v_economie_fiche_periode, v_benefice_periode, v_couverture_stock,
-- v_win_rate, v_sante_business) sont des FONCTIONS SQL paramétrées
-- (organisation, du, au, boutiques[], marches[], niches[]) qui appellent les mêmes
-- règles que packages/chiffres. Elles sont écrites en M10.

-- =====================================================================
-- SÉCURITÉ : RLS sur toutes les tables qui ont organisation_id
-- =====================================================================
-- Dans Supabase, auth.uid() renvoie l'utilisateur connecté.
create or replace function est_membre(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membres m
                 where m.organisation_id = org and m.utilisateur_id = auth.uid() and m.actif)
$$;

do $$
declare t record;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_name = c.table_name and tb.table_schema = c.table_schema
    where c.table_schema = 'public' and c.column_name = 'organisation_id' and tb.table_type = 'BASE TABLE'
  loop
    execute format('alter table %I enable row level security', t.table_name);
    execute format('create policy membre_lit on %I for select using (organisation_id is null or est_membre(organisation_id))', t.table_name);
    execute format('create policy membre_ecrit on %I for all using (est_membre(organisation_id)) with check (est_membre(organisation_id))', t.table_name);
  end loop;
end $$;
-- Règles plus fines à ajouter par module :
--   - livreur : commandes où livreur_id = son livreur, aucune table d'argent ;
--   - périmètre : boutique_id / marche ∈ perimetres_membre si le membre en a ;
--   - écritures d'argent et de stock : uniquement via l'API (clé service), pas depuis le navigateur.

-- =====================================================================
-- RÉFÉRENTIEL : les 27 niches
-- =====================================================================
insert into niches (id, nom, illustration, teinte) values
 (1,'Auto et Moto','auto',215),(2,'Santé et Bien-être','sante',350),(3,'Beauté et Soins personnels','beaute',330),
 (4,'Mode et Accessoires','mode',280),(5,'Technologie et Gadgets','tech',200),(6,'Maison et Décoration','maison',25),
 (7,'Cuisine et Alimentation','cuisine',12),(8,'Entretien et Nettoyage','entretien',185),(9,'Salle de bain et Hygiène','salle-de-bain',195),
 (10,'Bébés et Petite enfance','bebes',45),(11,'Maternité et Grossesse','maternite',340),(12,'Parents et Famille','famille',260),
 (13,'Sport et Fitness','sport',228),(14,'Sommeil et Confort','sommeil',250),(15,'Seniors et Mobilité','seniors',160),
 (16,'Voyage et Mobilité','voyage',205),(17,'Sécurité et Protection','securite',222),(18,'Bricolage et Outillage','bricolage',35),
 (19,'Création de Contenu','contenu',300),(20,'Jeux et Divertissement','jeux',268),(21,'Bureau et Business','bureau',210),
 (22,'Agriculture, Jardin et Élevage','agriculture',120),(23,'Anti-nuisibles','anti-nuisibles',80),(24,'Couple et Intimité','couple',345),
 (25,'Animaux de compagnie','animaux',28),(26,'Éducation et Apprentissage','education',240),(27,'Énergie et Autonomie','energie',140);
