-- 0010 · Suivi des commandes (J07) : notes, historique des statuts, commandes saisies à la main.
-- Tables conformes au diagramme validé le 27 déc. 2026 (docs/diagrammes, vue j07).
-- historique_statuts, retirée en J05, revient : la fiche J07 en a besoin (chronologie, traçabilité).
-- Pas d'organisation_id en double : notes et historique la retrouvent par la commande.

create type origine_commande as enum ('shopify', 'manuelle');
create type auteur_statut as enum ('humain', 'agent', 'livreur', 'import');

-- =====================================================================
-- Commandes saisies à la main : pas de numéro Shopify
-- =====================================================================
alter table commandes add column origine origine_commande not null default 'shopify';
alter table commandes alter column shopify_id drop not null;
alter table commandes add constraint commandes_shopify_id_selon_origine
  check ((origine = 'shopify') = (shopify_id is not null));

-- =====================================================================
-- Tables
-- =====================================================================
create table notes_commande (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes(id) on delete cascade,
  texte text not null check (length(btrim(texte)) between 1 and 2000),
  auteur_id uuid references membres(id) on delete set null,
  cree_le timestamptz not null default now()
);
create index notes_commande_commande on notes_commande (commande_id, cree_le);

create table historique_statuts (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes(id) on delete cascade,
  ancien statut_commande,                                  -- vide à la création
  nouveau statut_commande not null,
  motif text,
  par auteur_statut not null,
  membre_id uuid references membres(id) on delete set null,  -- si par = humain ou livreur
  cree_le timestamptz not null default now()
);
create index historique_statuts_commande on historique_statuts (commande_id, cree_le);

-- =====================================================================
-- Traçabilité : chaque création et chaque changement de statut écrit une ligne d'historique,
-- dans la même transaction. L'auteur vient du service de changement de statut
-- (konfirm.par, posé pour la transaction) ; le membre, du jeton vérifié (auth.uid()).
-- Sans auteur posé : humain si un membre est connecté, sinon import (worker Shopify).
-- =====================================================================
create function technique.tracer_statut() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  qui public.auteur_statut;
  membre uuid;
begin
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
    return new;
  end if;
  select m.id into membre from public.membres m
    join public.boutiques b on b.organisation_id = m.organisation_id
    where b.id = new.boutique_id and m.utilisateur_id = auth.uid() and m.actif;
  qui := coalesce(
    nullif(current_setting('konfirm.par', true), '')::public.auteur_statut,
    case when membre is not null then 'humain' else 'import' end::public.auteur_statut
  );
  insert into public.historique_statuts (commande_id, ancien, nouveau, motif, par, membre_id)
  values (new.id, case when tg_op = 'UPDATE' then old.statut end, new.statut, new.motif, qui,
          case when qui in ('humain', 'livreur') then membre end);
  return new;
end $$;
create trigger konfirm_tracer_statut after insert or update of statut on commandes
  for each row execute function technique.tracer_statut();

-- Une note est signée par le membre connecté, jamais par le navigateur.
create function technique.signer_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select m.id into new.auteur_id from public.membres m
    where m.organisation_id = technique.organisation_commande(new.commande_id)
      and m.utilisateur_id = auth.uid() and m.actif;
  return new;
end $$;
create trigger konfirm_signer_note before insert on notes_commande
  for each row execute function technique.signer_note();

revoke all on function technique.tracer_statut(), technique.signer_note() from public;

-- Les commandes déjà reçues reçoivent leur ligne de création.
insert into historique_statuts (commande_id, ancien, nouveau, motif, par, cree_le)
select id, null, statut, motif, 'import', cree_le from commandes;

-- =====================================================================
-- Accès et RLS. Une commande ne se supprime jamais (aucun droit de suppression) ; notes et
-- historique non plus. L'historique n'est écrit que par le déclencheur.
-- =====================================================================
alter table notes_commande enable row level security;
alter table historique_statuts enable row level security;
revoke all on notes_commande, historique_statuts from anon, authenticated;

grant select on notes_commande to authenticated;
grant insert (commande_id, texte) on notes_commande to authenticated;
create policy notes_commande_lire on notes_commande for select to authenticated
  using (technique.a_droit(technique.organisation_commande(commande_id), 'commandes.voir'));
create policy notes_commande_ajouter on notes_commande for insert to authenticated
  with check (technique.a_droit(technique.organisation_commande(commande_id), 'commandes.gerer'));

grant select on historique_statuts to authenticated;
create policy historique_statuts_lire on historique_statuts for select to authenticated
  using (technique.a_droit(technique.organisation_commande(commande_id), 'commandes.voir'));

-- Changement de statut à la main : la date de livraison suit le statut ; « Reprendre la main »
-- coupe les messages automatiques de l'agent.
grant update (livree_le, reprise_en_main) on commandes to authenticated;

-- Commande saisie à la main (et son client, s'il est nouveau) : origine manuelle seulement.
grant insert (boutique_id, origine, numero, produit_id, client_id, adresse, ville, unites, montant,
  statut, motif, en_test, recue_le) on commandes to authenticated;
create policy commandes_saisir on commandes for insert to authenticated
  with check (origine = 'manuelle'
    and technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'));

grant insert (boutique_id, telephone, nom) on clients to authenticated;
create policy clients_saisir on clients for insert to authenticated
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'));
