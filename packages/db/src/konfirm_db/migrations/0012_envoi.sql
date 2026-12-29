-- 0012 · Envoi WhatsApp et protection anti-blocage (J09).
-- Tables conformes au diagramme validé le 29 déc. 2026 (docs/diagrammes, vue j09) :
-- file_envoi n'a ni organisation_id ni numero_id (le message les donne : message → conversation
-- → numéro → boutique) ; restrictions_numero est le journal des arrêts d'un numéro.
-- Les valeurs du PDF anti-blocage (13 déc. 2026) ne sont pas en base : elles vivent dans le code
-- de réglages (konfirm_integrations.whatsapp.reglages).

-- =====================================================================
-- numeros_whatsapp : âge et palier de chauffe
-- =====================================================================
alter table numeros_whatsapp
  add column chauffe_depuis timestamptz,              -- âge du numéro (règles 1-3), remis à zéro règle 55
  add column palier smallint not null default 0 check (palier between 0 and 5),
  add column palier_le timestamptz;                   -- dernier changement de palier (règles 5 et 20)
-- Un numéro déjà connecté chauffe depuis sa connexion.
update numeros_whatsapp set chauffe_depuis = connecte_le where connecte_le is not null;

-- =====================================================================
-- messages : heure réelle d'envoi et statut « livré » (2 coches, règle 47)
-- =====================================================================
alter table messages add column envoye_le timestamptz;
alter table messages drop constraint messages_statut_envoi_check;
alter table messages add constraint messages_statut_envoi_check
  check (statut_envoi in ('en_file', 'envoye', 'livre', 'lu', 'echec'));
create index messages_envoyes on messages (envoye_le) where envoye_le is not null;

-- =====================================================================
-- Tables
-- =====================================================================
create table file_envoi (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null unique references messages(id) on delete cascade,
  envoyer_apres timestamptz not null,                 -- cadence, 8 h-21 h à l'heure du client
  essais int not null default 0 check (essais >= 0),
  verrou_jusqua timestamptz,                          -- pris par un worker
  derniere_erreur text check (length(derniere_erreur) <= 500)  -- jamais de téléphone ni de secret
);
create index file_envoi_a_envoyer on file_envoi (envoyer_apres);

create table modeles_message (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  langue text not null default 'fr' check (langue ~ '^[a-z]{2}$'),
  usage text not null check (usage ~ '^[a-z][a-z_]{1,39}$'),
  texte text not null check (length(btrim(texte)) between 1 and 399),     -- règle 28 : moins de 400
  approuve_meta boolean not null default false,       -- V2 (API Meta) : reste à false en V1
  nom_meta text,                                      -- V2, vide en V1
  unique (organisation_id, usage, langue, texte)      -- des variantes, jamais deux fois la même
);

create table restrictions_numero (
  id uuid primary key default gen_random_uuid(),
  numero_id uuid not null references numeros_whatsapp(id) on delete cascade,
  type text not null
    check (type in ('ralentir', 'repos', 'reprise', 'retrait', 'sans_nouveaux', 'arret', 'pause')),
  motif text not null check (motif ~ '^[a-z0-9_]{2,40}$'),
  debut timestamptz not null default now(),
  fin timestamptz,                                    -- vide : jusqu'à intervention (règle 51)
  leve_le timestamptz,                                -- levée à la main avant la fin
  check (fin is null or fin > debut),
  check (leve_le is null or leve_le >= debut)
);
create index restrictions_numero_numero on restrictions_numero (numero_id, debut desc);

-- =====================================================================
-- Fonction d'aide pour la RLS : l'organisation d'un message
-- =====================================================================
create function technique.organisation_message(p_message uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.numeros_whatsapp n on n.id = c.numero_id
  join public.boutiques b on b.id = n.boutique_id
  where m.id = p_message
$$;
revoke all on function technique.organisation_message(uuid) from public;
grant execute on function technique.organisation_message(uuid) to authenticated;

-- =====================================================================
-- Accès et RLS. La file et les arrêts sont écrits par le worker seul ; le navigateur les lit.
-- Seule action depuis l'écran : lever un arrêt (leve_le). Aucune suppression.
-- =====================================================================
grant select (chauffe_depuis, palier, palier_le) on numeros_whatsapp to authenticated;

alter table file_envoi enable row level security;
alter table modeles_message enable row level security;
alter table restrictions_numero enable row level security;
revoke all on file_envoi, modeles_message, restrictions_numero from anon, authenticated;

grant select on file_envoi to authenticated;
create policy file_envoi_lire on file_envoi for select to authenticated
  using (technique.a_droit(technique.organisation_message(message_id), 'commandes.voir'));

grant select on modeles_message to authenticated;
create policy modeles_message_lire on modeles_message for select to authenticated
  using (technique.a_droit(organisation_id, 'configuration.voir'));

grant select on restrictions_numero to authenticated;
grant update (leve_le) on restrictions_numero to authenticated;
create policy restrictions_numero_lire on restrictions_numero for select to authenticated
  using (technique.a_droit(technique.organisation_numero(numero_id), 'configuration.voir'));
create policy restrictions_numero_lever on restrictions_numero for update to authenticated
  using (technique.a_droit(technique.organisation_numero(numero_id), 'configuration.modifier'))
  with check (technique.a_droit(technique.organisation_numero(numero_id), 'configuration.modifier'));
