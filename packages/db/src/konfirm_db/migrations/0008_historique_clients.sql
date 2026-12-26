-- 0008 · Import de l'historique Shopify, clients et liste noire (J06, diagramme validé le 26 déc.).
-- - imports_shopify : suivi et reprise de l'import (curseur Shopify, commandes lues, total).
-- - historique_commandes_jour : historique importé, déjà agrégé (produit × jour × pays).
--   Il s'arrête à la veille de la connexion : les commandes suivantes arrivent par webhook.
-- - liste_noire : un numéro pour toute l'organisation ; signalements_liste_noire : qui l'a
--   signalé et pourquoi (plusieurs membres peuvent signaler le même numéro).
-- - clients.score_risque et clients.liste_noire sont retirés : le score se calcule
--   (packages/chiffres), la liste noire vit dans sa table. Colonnes vides à ce jour.

create type etat_import as enum ('en_attente', 'en_cours', 'fini', 'erreur');

create table imports_shopify (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references boutiques(id) on delete cascade,
  du date not null,
  au date not null,
  etat etat_import not null default 'en_attente',
  curseur text,                                  -- reprise après coupure
  lignes int not null default 0 check (lignes >= 0),
  total int check (total >= 0),                  -- annoncé par Shopify, pour la barre
  erreur text,                                   -- message court, jamais de secret
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  check (du <= au)
);
create index imports_shopify_boutique on imports_shopify (boutique_id, cree_le desc);
-- Un seul import en attente ou en cours par boutique.
create unique index imports_shopify_un_actif on imports_shopify (boutique_id)
  where etat in ('en_attente', 'en_cours');
create function technique.maj_maj_le() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.maj_le := now();
  return new;
end $$;
revoke all on function technique.maj_maj_le() from public;
create trigger konfirm_maj_le before update on imports_shopify
  for each row execute function technique.maj_maj_le();

create table historique_commandes_jour (
  produit_id uuid not null references produits(id) on delete cascade,
  jour date not null,                            -- au fuseau de l'organisation
  pays text not null check (pays ~ '^[A-Z]{2}$'), -- adresse de livraison, 'XX' si inconnu
  commandes int not null check (commandes > 0),  -- hors commandes de test
  primary key (produit_id, jour, pays)
);

create table liste_noire (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  telephone text not null check (telephone ~ '^\+[1-9][0-9]{6,14}$'),  -- E.164
  cree_le timestamptz not null default now(),
  unique (organisation_id, telephone)
);

create table signalements_liste_noire (
  liste_noire_id uuid not null references liste_noire(id) on delete cascade,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  motif text check (char_length(motif) <= 300),
  signale_le timestamptz not null default now(),
  primary key (liste_noire_id, utilisateur_id)
);
create index signalements_liste_noire_utilisateur on signalements_liste_noire (utilisateur_id);

alter table clients drop column score_risque, drop column liste_noire;

-- =====================================================================
-- Fonctions d'aide pour la RLS
-- =====================================================================
create function technique.organisation_produit(produit uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.produits p join public.boutiques b on b.id = p.boutique_id
  where p.id = produit
$$;
create function technique.organisation_liste_noire(entree uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.organisation_id from public.liste_noire l where l.id = entree
$$;
revoke all on function technique.organisation_produit(uuid),
  technique.organisation_liste_noire(uuid) from public;
grant execute on function technique.organisation_produit(uuid),
  technique.organisation_liste_noire(uuid) to authenticated;

-- =====================================================================
-- Accès et RLS. L'historique est écrit par le worker seul ; un import se lance depuis l'écran
-- Boutiques (configuration.modifier), il avance dans le worker.
-- =====================================================================
alter table imports_shopify enable row level security;
alter table historique_commandes_jour enable row level security;
alter table liste_noire enable row level security;
alter table signalements_liste_noire enable row level security;
revoke all on imports_shopify, historique_commandes_jour, liste_noire, signalements_liste_noire
  from anon, authenticated;

grant select on imports_shopify to authenticated;
grant insert (boutique_id, du, au) on imports_shopify to authenticated;
grant update (etat) on imports_shopify to authenticated;
create policy imports_shopify_lire on imports_shopify for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.voir'));
create policy imports_shopify_creer on imports_shopify for insert to authenticated
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));
-- Relancer un import en erreur : il repart de son curseur.
create policy imports_shopify_relancer on imports_shopify for update to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'))
  with check (etat = 'en_attente'
    and technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));

grant select on historique_commandes_jour to authenticated;
create policy historique_commandes_jour_lire on historique_commandes_jour for select to authenticated
  using (technique.a_droit(technique.organisation_produit(produit_id), 'produits.voir'));

grant select, delete on liste_noire to authenticated;
grant insert (organisation_id, telephone) on liste_noire to authenticated;
create policy liste_noire_lire on liste_noire for select to authenticated
  using (technique.a_droit(organisation_id, 'commandes.voir'));
create policy liste_noire_ajouter on liste_noire for insert to authenticated
  with check (technique.a_droit(organisation_id, 'commandes.gerer'));
create policy liste_noire_retirer on liste_noire for delete to authenticated
  using (technique.a_droit(organisation_id, 'commandes.gerer'));

grant select on signalements_liste_noire to authenticated;
grant insert (liste_noire_id, utilisateur_id, motif) on signalements_liste_noire to authenticated;
grant update (motif, signale_le) on signalements_liste_noire to authenticated;
create policy signalements_lire on signalements_liste_noire for select to authenticated
  using (technique.a_droit(technique.organisation_liste_noire(liste_noire_id), 'commandes.voir'));
-- On ne signale qu'en son propre nom.
create policy signalements_ajouter on signalements_liste_noire for insert to authenticated
  with check (utilisateur_id = (select auth.uid())
    and technique.a_droit(technique.organisation_liste_noire(liste_noire_id), 'commandes.gerer'));
create policy signalements_modifier on signalements_liste_noire for update to authenticated
  using (utilisateur_id = (select auth.uid())
    and technique.a_droit(technique.organisation_liste_noire(liste_noire_id), 'commandes.gerer'))
  with check (utilisateur_id = (select auth.uid()));
