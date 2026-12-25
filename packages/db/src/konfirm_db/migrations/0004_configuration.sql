-- 0004 · Configuration du business (J04).
-- Tables conformes au diagramme validé le 24 déc. 2026 : docs/diagrammes/j04.mmd.
-- Retirées à la validation : agence_frais (fusionnée dans agence_tarifs_pays.frais_par_commande)
-- et categories. agence_tarifs_pays n'a pas d'organisation_id : sa RLS passe par l'agence.

-- =====================================================================
-- Référentiel des 15 pays (CLAUDE.md, section 1.4), copié dans chaque organisation
-- =====================================================================
create table technique.marches_reference (
  code text primary key,
  ordre smallint not null unique,
  nom text not null,
  devise text not null,
  fuseau text not null,
  indicatif text not null,
  langue text not null
);
insert into technique.marches_reference (code, ordre, nom, devise, fuseau, indicatif, langue) values
  ('CI',  1, 'Côte d''Ivoire',     'XOF', 'Africa/Abidjan',     '+225', 'fr'),
  ('SN',  2, 'Sénégal',            'XOF', 'Africa/Dakar',       '+221', 'fr'),
  ('CM',  3, 'Cameroun',           'XAF', 'Africa/Douala',      '+237', 'fr'),
  ('MA',  4, 'Maroc',              'MAD', 'Africa/Casablanca',  '+212', 'fr'),
  ('ML',  5, 'Mali',               'XOF', 'Africa/Bamako',      '+223', 'fr'),
  ('BF',  6, 'Burkina Faso',       'XOF', 'Africa/Ouagadougou', '+226', 'fr'),
  ('KE',  7, 'Kenya',              'KES', 'Africa/Nairobi',     '+254', 'en'),
  ('CD',  8, 'RD Congo',           'CDF', 'Africa/Kinshasa',    '+243', 'fr'),
  ('GA',  9, 'Gabon',              'XAF', 'Africa/Libreville',  '+241', 'fr'),
  ('CG', 10, 'Congo-Brazzaville',  'XAF', 'Africa/Brazzaville', '+242', 'fr'),
  ('GN', 11, 'Guinée',             'GNF', 'Africa/Conakry',     '+224', 'fr'),
  ('NE', 12, 'Niger',              'XOF', 'Africa/Niamey',      '+227', 'fr'),
  ('TD', 13, 'Tchad',              'XAF', 'Africa/Ndjamena',    '+235', 'fr'),
  ('ZM', 14, 'Zambie',             'ZMW', 'Africa/Lusaka',      '+260', 'en'),
  ('CF', 15, 'Centrafrique',       'XAF', 'Africa/Bangui',      '+236', 'fr');

-- =====================================================================
-- Tables
-- =====================================================================
create table marches (                                     -- référentiel par organisation
  organisation_id uuid not null references organisations(id) on delete cascade,
  code text not null,                                      -- CI, SN, CM, MA…
  nom text not null,
  actif boolean not null default true,
  langue text not null default 'fr',
  devise text not null default 'XOF',
  taux_vers_xof numeric(14,6) not null default 1 check (taux_vers_xof > 0),  -- point ouvert : taux fixe saisi
  fuseau text not null,
  indicatif text not null,
  villes text[] not null default '{}',
  primary key (organisation_id, code)
);

create table couts_marche (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  marche text not null,
  livraison bigint not null default 0 check (livraison >= 0),          -- par commande livrée
  colis_refuse bigint not null default 0 check (colis_refuse >= 0),    -- coût d'un retour
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  valide_depuis date not null default current_date,
  foreign key (organisation_id, marche) references marches(organisation_id, code) on delete cascade,
  unique (organisation_id, marche, valide_depuis)
);

create table boutiques (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  initiales text,
  domaine_shopify text not null,
  marches text[] not null default '{}',
  secret_webhook_chiffre text,                             -- webhook manuel ; jamais lu par le navigateur
  jeton_app_chiffre text,                                  -- connexion de la boutique (OAuth) ; jamais lu par le navigateur
  mode text not null default 'webhook' check (mode in ('webhook', 'app')),
  connectee_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (organisation_id, domaine_shopify)
);

create table agences (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  type text not null default 'agence' check (type in ('agence', 'equipe')),  -- organisation à préciser (M7)
  contact text,
  delai_reversement_jours int not null default 7 check (delai_reversement_jours >= 0),
  stockage_par_unite_mois bigint not null default 0 check (stockage_par_unite_mois >= 0),
  active boolean not null default true,
  cree_le timestamptz not null default now()
);
create index agences_organisation on agences (organisation_id);

create table agence_tarifs_pays (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid not null references agences(id) on delete cascade,
  marche text not null,
  livraison bigint not null check (livraison >= 0),
  colis_refuse bigint not null check (colis_refuse >= 0),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  frais_par_commande bigint not null default 0 check (frais_par_commande >= 0),  -- ajouté à la livraison
  unique (agence_id, marche)
);

create table transitaires (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  nom text not null,
  pays_depart text not null,                               -- Chine, Dubaï, Turquie…
  contact text,
  marches text[] not null default '{}',
  avion_prix_kg bigint check (avion_prix_kg >= 0),
  avion_jours int check (avion_jours >= 0),
  bateau_prix_cbm bigint check (bateau_prix_cbm >= 0),
  bateau_jours int check (bateau_jours >= 0),
  note text,
  cree_le timestamptz not null default now()
);
create index transitaires_organisation on transitaires (organisation_id);

create table reglages (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  seuil_low bigint not null default 15000,
  seuil_middle bigint not null default 29900,
  couverture_reappro_semaines numeric(4,1) not null default 3 check (couverture_reappro_semaines > 0),
  jours_preparation int not null default 3 check (jours_preparation >= 0),
  objectif_confirmation numeric(4,1) not null default 75 check (objectif_confirmation between 0 and 100),
  objectif_livraison numeric(4,1) not null default 65 check (objectif_livraison between 0 and 100),
  seuil_confiance_agent numeric(3,2) not null default 0.75 check (seuil_confiance_agent between 0 and 1),
  depense_ia_max_jour bigint not null default 5000 check (depense_ia_max_jour >= 0),
  check (0 < seuil_low and seuil_low < seuil_middle)
);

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
-- Au plus un compte par défaut (pour payer, pour recevoir) par pays, parmi les comptes ouverts.
create unique index comptes_defaut_payer
  on comptes_tresorerie (organisation_id, marche) where defaut_payer and not ferme;
create unique index comptes_defaut_recevoir
  on comptes_tresorerie (organisation_id, marche) where defaut_recevoir and not ferme;

create table objectifs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  mois date not null check (mois = date_trunc('month', mois)::date),  -- 1er du mois
  benefice_vise bigint,
  ca_vise_par_pays jsonb not null default '{}',
  unique (organisation_id, mois)
);

-- =====================================================================
-- Préparation d'une organisation : ses 15 pays et ses réglages par défaut,
-- à la création (déclencheur), et pour celles qui existent déjà.
-- =====================================================================
create function technique.preparer_organisation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.marches (organisation_id, code, nom, devise, fuseau, indicatif, langue)
  select new.id, r.code, r.nom, r.devise, r.fuseau, r.indicatif, r.langue
  from technique.marches_reference r
  on conflict do nothing;
  insert into public.reglages (organisation_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger konfirm_preparer_organisation after insert on organisations
  for each row execute function technique.preparer_organisation();

insert into marches (organisation_id, code, nom, devise, fuseau, indicatif, langue)
select o.id, r.code, r.nom, r.devise, r.fuseau, r.indicatif, r.langue
from organisations o cross join technique.marches_reference r
on conflict do nothing;
insert into reglages (organisation_id) select id from organisations on conflict do nothing;

-- =====================================================================
-- Droits : recopie de droits.py (un test vérifie que les deux sont identiques)
-- =====================================================================
insert into technique.droits_roles (role, droit) values
  ('proprietaire', 'configuration.voir'), ('administrateur', 'configuration.voir'),
  ('media_buyer', 'configuration.voir'), ('logistique', 'configuration.voir'),
  ('confirmatrice', 'configuration.voir'),
  ('proprietaire', 'configuration.modifier'), ('administrateur', 'configuration.modifier'),
  ('proprietaire', 'tresorerie.voir'), ('administrateur', 'tresorerie.voir'),
  ('proprietaire', 'tresorerie.gerer'), ('administrateur', 'tresorerie.gerer');

-- Organisation d'une agence, pour la RLS de agence_tarifs_pays.
create function technique.organisation_agence(agence uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.organisation_id from public.agences a where a.id = agence
$$;
revoke all on function technique.organisation_agence(uuid) from public;
grant execute on function technique.organisation_agence(uuid) to authenticated;

-- =====================================================================
-- Accès et RLS. Pas de suppression, sauf un tarif d'agence (retirer un pays) :
-- on met en pause un marché, on désactive une agence, on ferme un compte.
-- =====================================================================
alter table marches enable row level security;
alter table couts_marche enable row level security;
alter table boutiques enable row level security;
alter table agences enable row level security;
alter table agence_tarifs_pays enable row level security;
alter table transitaires enable row level security;
alter table reglages enable row level security;
alter table comptes_tresorerie enable row level security;
alter table objectifs enable row level security;

revoke all on marches, couts_marche, boutiques, agences, agence_tarifs_pays, transitaires,
  reglages, comptes_tresorerie, objectifs from anon, authenticated;

grant select on marches, couts_marche, agences, agence_tarifs_pays, transitaires,
  reglages, comptes_tresorerie, objectifs to authenticated;
-- Les secrets d'une boutique ne sont jamais lisibles depuis le navigateur.
grant select (id, organisation_id, nom, initiales, domaine_shopify, marches, mode, connectee_le, cree_le)
  on boutiques to authenticated;

grant update (nom, actif, langue, devise, taux_vers_xof, fuseau, indicatif, villes) on marches to authenticated;
grant insert (organisation_id, marche, livraison, colis_refuse, commission_pct, valide_depuis)
  on couts_marche to authenticated;
grant update (livraison, colis_refuse, commission_pct, valide_depuis) on couts_marche to authenticated;
grant insert (organisation_id, nom, initiales, domaine_shopify, marches) on boutiques to authenticated;
grant update (nom, initiales, domaine_shopify, marches) on boutiques to authenticated;
grant insert (organisation_id, nom, type, contact, delai_reversement_jours, stockage_par_unite_mois, active)
  on agences to authenticated;
grant update (nom, type, contact, delai_reversement_jours, stockage_par_unite_mois, active)
  on agences to authenticated;
grant insert (agence_id, marche, livraison, colis_refuse, commission_pct, frais_par_commande)
  on agence_tarifs_pays to authenticated;
grant update (marche, livraison, colis_refuse, commission_pct, frais_par_commande)
  on agence_tarifs_pays to authenticated;
grant delete on agence_tarifs_pays to authenticated;
grant insert (organisation_id, nom, pays_depart, contact, marches, avion_prix_kg, avion_jours,
  bateau_prix_cbm, bateau_jours, note) on transitaires to authenticated;
grant update (nom, pays_depart, contact, marches, avion_prix_kg, avion_jours,
  bateau_prix_cbm, bateau_jours, note) on transitaires to authenticated;
grant update (seuil_low, seuil_middle, couverture_reappro_semaines, jours_preparation,
  objectif_confirmation, objectif_livraison, seuil_confiance_agent, depense_ia_max_jour)
  on reglages to authenticated;
grant insert (organisation_id, marche, type, nom, solde_ouverture, defaut_payer, defaut_recevoir)
  on comptes_tresorerie to authenticated;
grant update (marche, type, nom, solde_ouverture, defaut_payer, defaut_recevoir, ferme)
  on comptes_tresorerie to authenticated;
grant insert (organisation_id, mois, benefice_vise, ca_vise_par_pays) on objectifs to authenticated;
grant update (benefice_vise, ca_vise_par_pays) on objectifs to authenticated;

-- Tables lues avec « configuration.voir » et modifiées avec « configuration.modifier ».
create policy marches_lire on marches for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy marches_modifier on marches for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy couts_marche_lire on couts_marche for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy couts_marche_creer on couts_marche for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy couts_marche_modifier on couts_marche for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy boutiques_lire on boutiques for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy boutiques_creer on boutiques for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy boutiques_modifier on boutiques for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy agences_lire on agences for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy agences_creer on agences for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy agences_modifier on agences for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy agence_tarifs_lire on agence_tarifs_pays for select to authenticated
  using (technique.a_droit(technique.organisation_agence(agence_id), 'configuration.voir'));
create policy agence_tarifs_creer on agence_tarifs_pays for insert to authenticated
  with check (technique.a_droit(technique.organisation_agence(agence_id), 'configuration.modifier'));
create policy agence_tarifs_modifier on agence_tarifs_pays for update to authenticated
  using (technique.a_droit(technique.organisation_agence(agence_id), 'configuration.modifier'))
  with check (technique.a_droit(technique.organisation_agence(agence_id), 'configuration.modifier'));
create policy agence_tarifs_supprimer on agence_tarifs_pays for delete to authenticated
  using (technique.a_droit(technique.organisation_agence(agence_id), 'configuration.modifier'));

create policy transitaires_lire on transitaires for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy transitaires_creer on transitaires for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy transitaires_modifier on transitaires for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy reglages_lire on reglages for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy reglages_modifier on reglages for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

create policy objectifs_lire on objectifs for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy objectifs_creer on objectifs for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy objectifs_modifier on objectifs for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

-- La trésorerie a ses propres droits : ni le livreur, ni la confirmatrice ne la voient.
create policy comptes_lire on comptes_tresorerie for select to authenticated
  using (technique.a_droit(organisation_id, 'tresorerie.voir'));
create policy comptes_creer on comptes_tresorerie for insert to authenticated
  with check (technique.a_droit(organisation_id, 'tresorerie.gerer'));
create policy comptes_modifier on comptes_tresorerie for update to authenticated
  using (technique.a_droit(organisation_id, 'tresorerie.gerer'))
  with check (technique.a_droit(organisation_id, 'tresorerie.gerer'));
