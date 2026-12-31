-- 0013 · Conversations, STOP, relances et cloche de notifications (J10).
-- Tables conformes au diagramme validé le 30 déc. 2026 (docs/diagrammes, vue j10) :
-- relances_planifiees n'a pas d'organisation_id (la commande la donne) ; type remplace
-- scenario_id (pas de scénarios en V1) ; alertes = la cloche, une seule ouverte par type et objet.
-- « Attend un humain » est une alerte humain_requis ouverte sur la conversation ; « pas commandé »
-- est une commande annulée avec son motif ; les notes sont celles de la commande (J07).

-- =====================================================================
-- Colonnes ajoutées
-- =====================================================================
alter table clients add column stop_le timestamptz;                  -- date du STOP (règle 49)
update clients set stop_le = cree_le where stop and stop_le is null;
alter table messages add column duree_s int check (duree_s >= 0);    -- durée d'un vocal
alter table reglages add column transcription_minutes_jour int not null default 60
  check (transcription_minutes_jour >= 0);                           -- plafond par organisation

-- =====================================================================
-- Tables
-- =====================================================================
create table relances_planifiees (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes(id) on delete cascade,
  type text not null check (type in ('rappel_2h', 'relance_4h', 'report')),
  etape smallint not null default 1 check (etape >= 1),
  prevue_a timestamptz not null,                     -- calculée à l'heure locale du marché
  envoyee_le timestamptz,
  annulee_le timestamptz,                            -- jamais supprimée : annulée
  unique (commande_id, type, etape),                 -- jamais deux fois
  check (envoyee_le is null or annulee_le is null)
);
create index relances_dues on relances_planifiees (prevue_a)
  where envoyee_le is null and annulee_le is null;

create table alertes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  type text not null check (type ~ '^[a-z][a-z0-9_]{1,59}$'),
  objet_type text check (objet_type ~ '^[a-z][a-z_]{1,39}$'),
  objet_id uuid,
  gravite urgence not null,
  details jsonb not null default '{}',
  vue_le timestamptz,
  reglee_le timestamptz,
  cree_le timestamptz not null default now(),
  check ((objet_type is null) = (objet_id is null))
);
-- Une seule alerte ouverte par (organisation, type, objet) : la cloche ne se remplit pas en boucle.
create unique index alertes_une_ouverte on alertes
  (organisation_id, type, coalesce(objet_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where reglee_le is null;
create index alertes_recentes on alertes (organisation_id, cree_le desc);

-- =====================================================================
-- Accès et RLS. Le worker écrit ; le navigateur lit la cloche et marque une alerte vue ou
-- réglée ; les relances se lisent par la commande. Aucune suppression.
-- =====================================================================
alter table relances_planifiees enable row level security;
alter table alertes enable row level security;
revoke all on relances_planifiees, alertes from anon, authenticated;

-- clients et messages se lisent déjà en entier (0006, 0011) ; le plafond se règle comme le reste.
grant update (transcription_minutes_jour) on reglages to authenticated;

grant select on relances_planifiees to authenticated;
create policy relances_planifiees_lire on relances_planifiees for select to authenticated
  using (technique.a_droit(technique.organisation_commande(commande_id), 'commandes.voir'));

grant select on alertes to authenticated;
grant update (vue_le, reglee_le) on alertes to authenticated;
create policy alertes_lire on alertes for select to authenticated
  using (technique.a_droit(organisation_id, 'commandes.voir'));
create policy alertes_marquer on alertes for update to authenticated
  using (technique.a_droit(organisation_id, 'commandes.voir'))
  with check (technique.a_droit(organisation_id, 'commandes.voir'));
