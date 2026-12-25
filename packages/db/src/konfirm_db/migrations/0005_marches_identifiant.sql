-- 0005 · Marchés avec leur propre identifiant (J04, diagramme validé le 24 déc. 2026).
-- - marches reçoit un id ; c'est l'utilisateur qui crée ses marchés (un des 15 pays,
--   une fois par organisation) : plus de copie automatique des 15 pays.
-- - agences, couts_marche et comptes_tresorerie sont reliées à marches par marche_id,
--   sans organisation_id : leur RLS passe par le marché.
-- - une agence a un seul marché : ses tarifs sont dans agences, agence_tarifs_pays disparaît.
-- Les tables reconstruites étaient vides ; la migration s'arrête si ce n'est pas le cas.

do $$
begin
  if exists (select 1 from agence_tarifs_pays) or exists (select 1 from agences)
     or exists (select 1 from couts_marche) or exists (select 1 from comptes_tresorerie) then
    raise exception 'tables de configuration non vides : migration à reprendre à la main';
  end if;
end $$;

drop table agence_tarifs_pays, agences, couts_marche, comptes_tresorerie;
drop function technique.organisation_agence(uuid);

-- =====================================================================
-- marches : identifiant propre, créés par l'utilisateur
-- =====================================================================
-- Seule la création des réglages reste automatique.
create or replace function technique.preparer_organisation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reglages (organisation_id) values (new.id) on conflict do nothing;
  return new;
end $$;

delete from marches;  -- les 15 pays copiés d'office par la 0004
alter table marches drop constraint marches_pkey;
alter table marches add column id uuid primary key default gen_random_uuid();
alter table marches add constraint marches_organisation_code unique (organisation_id, code);
alter table marches add constraint marches_code_connu
  foreign key (code) references technique.marches_reference(code);

-- Pré-remplit un nouveau marché depuis le référentiel (nom, devise, fuseau, indicatif, langue).
create function technique.completer_marche() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r technique.marches_reference%rowtype;
begin
  select * into r from technique.marches_reference where code = new.code;
  if found then
    new.nom := coalesce(new.nom, r.nom);
    new.devise := coalesce(new.devise, r.devise);
    new.fuseau := coalesce(new.fuseau, r.fuseau);
    new.indicatif := coalesce(new.indicatif, r.indicatif);
    new.langue := coalesce(new.langue, r.langue);
  end if;
  return new;
end $$;
alter table marches alter column langue drop default, alter column devise drop default;
create trigger konfirm_completer_marche before insert on marches
  for each row execute function technique.completer_marche();

-- Organisation d'un marché, pour la RLS des tables reliées à marches.
create function technique.organisation_marche(marche uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.organisation_id from public.marches m where m.id = marche
$$;

-- =====================================================================
-- Tables reliées à marches
-- =====================================================================
create table couts_marche (
  id uuid primary key default gen_random_uuid(),
  marche_id uuid not null references marches(id) on delete cascade,
  livraison bigint not null default 0 check (livraison >= 0),          -- par commande livrée
  colis_refuse bigint not null default 0 check (colis_refuse >= 0),    -- coût d'un retour
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  valide_depuis date not null default current_date,
  unique (marche_id, valide_depuis)
);

create table agences (
  id uuid primary key default gen_random_uuid(),
  marche_id uuid not null references marches(id) on delete cascade,
  nom text not null,
  type text not null default 'agence' check (type in ('agence', 'equipe')),  -- organisation à préciser (M7)
  contact text,
  delai_reversement_jours int not null default 7 check (delai_reversement_jours >= 0),
  stockage_par_unite_mois bigint not null default 0 check (stockage_par_unite_mois >= 0),
  livraison bigint not null default 0 check (livraison >= 0),          -- par commande livrée
  colis_refuse bigint not null default 0 check (colis_refuse >= 0),    -- coût d'un retour
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  frais_par_commande bigint not null default 0 check (frais_par_commande >= 0),  -- ajouté à la livraison
  active boolean not null default true,
  cree_le timestamptz not null default now()
);
create index agences_marche on agences (marche_id);

create table comptes_tresorerie (
  id uuid primary key default gen_random_uuid(),
  marche_id uuid not null references marches(id) on delete cascade,
  type type_compte not null,
  nom text not null,
  solde_ouverture bigint not null default 0,
  defaut_payer boolean not null default false,
  defaut_recevoir boolean not null default false,
  ferme boolean not null default false
);
create index comptes_tresorerie_marche on comptes_tresorerie (marche_id);
-- Au plus un compte par défaut (pour payer, pour recevoir) par marché, parmi les comptes ouverts.
create unique index comptes_defaut_payer on comptes_tresorerie (marche_id) where defaut_payer and not ferme;
create unique index comptes_defaut_recevoir on comptes_tresorerie (marche_id) where defaut_recevoir and not ferme;

-- =====================================================================
-- Accès et RLS
-- =====================================================================
revoke all on function technique.completer_marche(), technique.organisation_marche(uuid) from public;
grant execute on function technique.organisation_marche(uuid) to authenticated;
-- La liste des 15 pays sert au choix d'un nouveau marché.
grant select on technique.marches_reference to authenticated;

grant insert (organisation_id, code, nom, actif, langue, devise, taux_vers_xof, fuseau, indicatif, villes)
  on marches to authenticated;
create policy marches_creer on marches for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

alter table couts_marche enable row level security;
alter table agences enable row level security;
alter table comptes_tresorerie enable row level security;
revoke all on couts_marche, agences, comptes_tresorerie from anon, authenticated;
grant select on couts_marche, agences, comptes_tresorerie to authenticated;

grant insert (marche_id, livraison, colis_refuse, commission_pct, valide_depuis) on couts_marche to authenticated;
grant update (livraison, colis_refuse, commission_pct, valide_depuis) on couts_marche to authenticated;
grant insert (marche_id, nom, type, contact, delai_reversement_jours, stockage_par_unite_mois,
  livraison, colis_refuse, commission_pct, frais_par_commande, active) on agences to authenticated;
grant update (nom, type, contact, delai_reversement_jours, stockage_par_unite_mois,
  livraison, colis_refuse, commission_pct, frais_par_commande, active) on agences to authenticated;
grant insert (marche_id, type, nom, solde_ouverture, defaut_payer, defaut_recevoir)
  on comptes_tresorerie to authenticated;
grant update (type, nom, solde_ouverture, defaut_payer, defaut_recevoir, ferme)
  on comptes_tresorerie to authenticated;

create policy couts_marche_lire on couts_marche for select to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.voir'));
create policy couts_marche_creer on couts_marche for insert to authenticated
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'));
create policy couts_marche_modifier on couts_marche for update to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'))
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'));

create policy agences_lire on agences for select to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.voir'));
create policy agences_creer on agences for insert to authenticated
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'));
create policy agences_modifier on agences for update to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'))
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'configuration.modifier'));

create policy comptes_lire on comptes_tresorerie for select to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'tresorerie.voir'));
create policy comptes_creer on comptes_tresorerie for insert to authenticated
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'tresorerie.gerer'));
create policy comptes_modifier on comptes_tresorerie for update to authenticated
  using (technique.a_droit(technique.organisation_marche(marche_id), 'tresorerie.gerer'))
  with check (technique.a_droit(technique.organisation_marche(marche_id), 'tresorerie.gerer'));
