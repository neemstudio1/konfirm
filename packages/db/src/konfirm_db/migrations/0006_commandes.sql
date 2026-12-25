-- 0006 · Connexion Shopify et commandes (J05, diagramme validé le 25 déc. 2026).
-- - boutiques : une boutique Shopify connectée, dans une seule organisation ; ses marchés passent
--   dans la table d'association boutique_marches.
-- - produits, clients : appartiennent à une boutique.
-- - commandes : organisation retrouvée par la boutique ; le pays vient de l'agence qui livre
--   (ou du marché unique de la boutique).
-- - webhooks_recus : journal des webhooks Shopify et dédoublonnage.

-- =====================================================================
-- boutiques : connexion Shopify, marchés dans boutique_marches
-- =====================================================================
create table boutique_marches (
  boutique_id uuid not null references boutiques(id) on delete cascade,
  marche_id uuid not null references marches(id) on delete cascade,
  primary key (boutique_id, marche_id)
);
create index boutique_marches_marche on boutique_marches (marche_id);

-- Reprise des marchés déjà saisis (codes pays) dans la table d'association.
insert into boutique_marches (boutique_id, marche_id)
select b.id, m.id
from boutiques b
cross join lateral unnest(b.marches) as c(code)
join marches m on m.organisation_id = b.organisation_id and m.code = c.code
on conflict do nothing;

-- Domaine en minuscules ; s'il ne finit pas par .myshopify.com, la migration s'arrête.
update boutiques set domaine_shopify = lower(trim(domaine_shopify));
do $$
begin
  if exists (select 1 from boutiques
             where domaine_shopify !~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$') then
    raise exception 'boutique dont le domaine ne finit pas par .myshopify.com : à corriger à la main';
  end if;
end $$;

drop policy boutiques_lire on boutiques;
drop policy boutiques_creer on boutiques;
drop policy boutiques_modifier on boutiques;
revoke all on boutiques from authenticated;

alter table boutiques
  drop constraint boutiques_organisation_id_domaine_shopify_key,
  drop column marches,
  drop column secret_webhook_chiffre,
  drop column jeton_app_chiffre,
  drop column mode,
  add constraint boutiques_domaine_unique unique (domaine_shopify),
  add constraint boutiques_domaine_shopify
    check (domaine_shopify ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'),
  add column etat text not null default 'en_attente'
    check (etat in ('en_attente', 'connectee', 'a_reconnecter', 'deconnectee')),
  add column jeton_acces_chiffre text,                   -- 1 h, chiffré ; jamais lu par le navigateur
  add column jeton_expire_le timestamptz,
  add column jeton_rafraichissement_chiffre text,        -- 90 jours, chiffré ; jamais lu par le navigateur
  add column rafraichissement_expire_le timestamptz,
  add column autorisations text[] not null default '{}',
  add column deconnectee_le timestamptz;                 -- app désinstallée

-- =====================================================================
-- Tables du jour
-- =====================================================================
create table webhooks_recus (
  id bigserial primary key,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  webhook_id text not null,                              -- en-tête X-Shopify-Webhook-Id
  sujet text not null,                                   -- orders/create, app/uninstalled…
  doublons int not null default 0 check (doublons >= 0), -- reçus en plus, ignorés
  recu_le timestamptz not null default now(),
  traite_le timestamptz,
  unique (boutique_id, webhook_id)
);
create index webhooks_recus_boutique_recu on webhooks_recus (boutique_id, recu_le desc);

create table produits (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references boutiques(id) on delete cascade,
  produit_shopify text,                                  -- n° produit Shopify, pour reconnaître les commandes
  nom text not null,
  niche_id smallint references niches(id),
  photo_url text,
  prix_achat bigint check (prix_achat >= 0),
  prix_vente bigint check (prix_vente >= 0),
  fournisseur text,
  pays_achat text,
  poids_kg numeric(8,3) check (poids_kg >= 0),
  volume_cbm numeric(10,5) check (volume_cbm >= 0),
  transport_prevu mode_transport not null default 'avion',
  phase phase_produit not null default 'test',
  a_completer boolean not null default false,            -- créé tout seul depuis une commande Shopify
  cree_le timestamptz not null default now(),
  unique (boutique_id, produit_shopify),
  constraint produits_complet check (a_completer or (niche_id is not null and prix_achat is not null))
);

create table clients (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references boutiques(id) on delete cascade,
  telephone text not null check (telephone ~ '^\+[1-9][0-9]{6,14}$'),  -- E.164
  nom text,
  villes text[] not null default '{}',
  score_risque smallint not null default 0,
  liste_noire boolean not null default false,
  sans_whatsapp boolean not null default false,
  stop boolean not null default false,                   -- a écrit STOP
  cree_le timestamptz not null default now(),
  unique (boutique_id, telephone)
);

-- Une commande est un fait : ni la boutique, ni le produit, ni le client ne l'emportent en
-- disparaissant (pas de « on delete cascade »).
create table commandes (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references boutiques(id),
  shopify_id text not null,
  numero text,
  produit_id uuid not null references produits(id),      -- produit principal
  client_id uuid not null references clients(id),
  adresse text,
  ville text,
  unites int not null default 1 check (unites > 0),
  montant bigint not null check (montant >= 0),          -- encaissé attendu (réel à la livraison)
  montant_local bigint,
  devise text,
  taux numeric(14,6) check (taux > 0),
  statut statut_commande not null default 'nouvelle',
  motif text,
  en_test boolean not null default false,
  recue_le timestamptz not null,
  livree_le timestamptz,
  agence_id uuid references agences(id),                 -- donne le pays de la commande
  utm_source text,
  utm_campaign text,
  crea text,
  risque smallint not null default 0,
  relances int not null default 0 check (relances >= 0),
  reprise_en_main boolean not null default false,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (boutique_id, shopify_id)                       -- idempotence du webhook
);
create index commandes_boutique_recue on commandes (boutique_id, recue_le);
create index commandes_boutique_livree on commandes (boutique_id, livree_le) where livree_le is not null;
create index commandes_boutique_statut on commandes (boutique_id, statut);
create index commandes_client on commandes (client_id);
create index commandes_produit on commandes (produit_id);
create index commandes_agence on commandes (agence_id) where agence_id is not null;
create trigger konfirm_modifie_le before update on commandes
  for each row execute function technique.maj_modifie_le();

create table lignes_commande (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes(id) on delete cascade,
  produit_shopify text,
  variante_shopify text,
  titre text,
  unites int not null check (unites > 0),
  prix_unitaire bigint not null check (prix_unitaire >= 0),
  offre text
);
create index lignes_commande_commande on lignes_commande (commande_id);

-- =====================================================================
-- Cohérence : tout ce qui est relié à une commande vient de sa boutique
-- =====================================================================
create function technique.verifier_commande() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.produits p where p.id = new.produit_id and p.boutique_id = new.boutique_id) then
    raise exception 'produit d''une autre boutique' using errcode = '23514';
  end if;
  if not exists (select 1 from public.clients c where c.id = new.client_id and c.boutique_id = new.boutique_id) then
    raise exception 'client d''une autre boutique' using errcode = '23514';
  end if;
  -- L'agence livre dans un des marchés de la boutique.
  if new.agence_id is not null and not exists (
    select 1 from public.agences a
    join public.boutique_marches bm on bm.marche_id = a.marche_id
    where a.id = new.agence_id and bm.boutique_id = new.boutique_id
  ) then
    raise exception 'agence hors des marchés de la boutique' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger konfirm_verifier_commande before insert or update of boutique_id, produit_id, client_id, agence_id
  on commandes for each row execute function technique.verifier_commande();

-- Un marché de la boutique appartient à la même organisation.
create function technique.verifier_boutique_marche() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.boutiques b join public.marches m on m.organisation_id = b.organisation_id
    where b.id = new.boutique_id and m.id = new.marche_id
  ) then
    raise exception 'marché d''une autre organisation' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger konfirm_verifier_boutique_marche before insert or update on boutique_marches
  for each row execute function technique.verifier_boutique_marche();

-- =====================================================================
-- Droits (copie de konfirm_db.droits) et fonctions d'aide pour la RLS
-- =====================================================================
insert into technique.droits_roles (role, droit) values
  ('proprietaire', 'commandes.voir'), ('administrateur', 'commandes.voir'),
  ('media_buyer', 'commandes.voir'), ('logistique', 'commandes.voir'),
  ('confirmatrice', 'commandes.voir'),
  ('proprietaire', 'commandes.gerer'), ('administrateur', 'commandes.gerer'),
  ('logistique', 'commandes.gerer'), ('confirmatrice', 'commandes.gerer'),
  ('proprietaire', 'produits.voir'), ('administrateur', 'produits.voir'),
  ('media_buyer', 'produits.voir'), ('logistique', 'produits.voir'),
  ('confirmatrice', 'produits.voir'),
  ('proprietaire', 'produits.gerer'), ('administrateur', 'produits.gerer'),
  ('media_buyer', 'produits.gerer'), ('logistique', 'produits.gerer');

create function technique.organisation_boutique(boutique uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.boutiques b where b.id = boutique
$$;
create function technique.organisation_commande(commande uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.commandes c join public.boutiques b on b.id = c.boutique_id
  where c.id = commande
$$;
revoke all on function technique.verifier_commande(), technique.verifier_boutique_marche(),
  technique.organisation_boutique(uuid), technique.organisation_commande(uuid) from public;
grant execute on function technique.organisation_boutique(uuid), technique.organisation_commande(uuid)
  to authenticated;

-- =====================================================================
-- Accès et RLS. Les commandes, clients, produits reçus de Shopify et le journal des webhooks sont
-- écrits par l'API (route webhook) et le worker, jamais depuis le navigateur. Pas de suppression :
-- une commande s'annule par son statut.
-- =====================================================================
alter table boutique_marches enable row level security;
alter table webhooks_recus enable row level security;
alter table produits enable row level security;
alter table clients enable row level security;
alter table commandes enable row level security;
alter table lignes_commande enable row level security;
revoke all on boutique_marches, webhooks_recus, produits, clients, commandes, lignes_commande
  from anon, authenticated;

-- boutiques : les jetons ne sont jamais lisibles depuis le navigateur ; la connexion Shopify
-- (état, jetons, autorisations) est écrite par l'API seule.
grant select (id, organisation_id, nom, initiales, domaine_shopify, etat, autorisations,
  connectee_le, deconnectee_le, cree_le) on boutiques to authenticated;
grant insert (organisation_id, nom, initiales, domaine_shopify) on boutiques to authenticated;
grant update (nom, initiales) on boutiques to authenticated;
create policy boutiques_lire on boutiques for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));
create policy boutiques_creer on boutiques for insert to authenticated
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));
create policy boutiques_modifier on boutiques for update to authenticated
  using (technique.a_droit(organisation_id, 'configuration.modifier'))
  with check (technique.a_droit(organisation_id, 'configuration.modifier'));

grant select, insert, delete on boutique_marches to authenticated;
create policy boutique_marches_lire on boutique_marches for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.voir'));
create policy boutique_marches_ajouter on boutique_marches for insert to authenticated
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));
create policy boutique_marches_retirer on boutique_marches for delete to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));

grant select on webhooks_recus to authenticated;
create policy webhooks_recus_lire on webhooks_recus for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.voir'));

grant select on produits to authenticated;
grant insert (boutique_id, produit_shopify, nom, niche_id, photo_url, prix_achat, prix_vente,
  fournisseur, pays_achat, poids_kg, volume_cbm, transport_prevu, phase) on produits to authenticated;
grant update (produit_shopify, nom, niche_id, photo_url, prix_achat, prix_vente, fournisseur,
  pays_achat, poids_kg, volume_cbm, transport_prevu, phase, a_completer) on produits to authenticated;
create policy produits_lire on produits for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'produits.voir'));
create policy produits_creer on produits for insert to authenticated
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'produits.gerer'));
create policy produits_modifier on produits for update to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'produits.gerer'))
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'produits.gerer'));

grant select on clients to authenticated;
grant update (nom, liste_noire) on clients to authenticated;
create policy clients_lire on clients for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.voir'));
create policy clients_modifier on clients for update to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'))
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'));

grant select on commandes to authenticated;
grant update (statut, motif, adresse, ville, agence_id) on commandes to authenticated;
create policy commandes_lire on commandes for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.voir'));
create policy commandes_modifier on commandes for update to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'))
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'commandes.gerer'));

grant select on lignes_commande to authenticated;
create policy lignes_commande_lire on lignes_commande for select to authenticated
  using (technique.a_droit(technique.organisation_commande(commande_id), 'commandes.voir'));
