-- 0011 · WhatsApp par QR code (J08) : numéros, conversations, messages, identifiant caché des clients.
-- Tables conformes au diagramme validé le 27 déc. 2026 (docs/diagrammes, vue j08) :
-- un numéro appartient à une seule boutique (l'organisation se retrouve par elle) ; pas
-- d'organisation_id dans conversations ni messages (RLS par le numéro et la conversation).
-- WAHA garde lui-même ses sessions (volume Docker) : Konfirm ne stocke que le nom de la session.

-- Les types mode_whatsapp et auteur_message existent depuis 0001_socle.

-- =====================================================================
-- clients : identifiant caché WhatsApp (@lid), jamais pris pour un téléphone
-- =====================================================================
alter table clients add column wa_lid text check (wa_lid ~ '^[0-9]+@lid$');
alter table clients add constraint clients_boutique_wa_lid unique (boutique_id, wa_lid);

-- =====================================================================
-- Tables
-- =====================================================================
create table numeros_whatsapp (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references boutiques(id) on delete cascade,
  libelle text not null check (length(btrim(libelle)) between 1 and 80),
  numero text not null check (numero ~ '^\+[1-9][0-9]{6,14}$'),          -- E.164
  mode mode_whatsapp not null default 'qr',
  statut text not null default 'en_attente'
    check (statut in ('connecte', 'deconnecte', 'en_attente', 'pause')),
  -- Valeurs de départ du PDF anti-blocage (13 déc. 2026) : règles 2, 11 et 5.
  plafond_jour int not null default 300 check (plafond_jour > 0),
  delai_min_s int not null default 45 check (delai_min_s >= 5),            -- règle 13 : 5 s au moins
  delai_max_s int not null default 120,
  montee_en_charge_jour int not null default 1 check (montee_en_charge_jour >= 0),
  sante smallint not null default 100 check (sante between 0 and 100),
  -- Nom de la session WAHA : tiré par la base, jamais choisi par le navigateur.
  session_waha text unique default ('k' || replace(gen_random_uuid()::text, '-', '')),
  ref_cloud text,                                                          -- V2 (API Meta)
  connecte_le timestamptz,
  unique (boutique_id, numero),
  check (delai_max_s >= delai_min_s),
  check (mode <> 'qr' or session_waha is not null)
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  numero_id uuid not null references numeros_whatsapp(id),
  commande_id uuid references commandes(id),                               -- commande en cours
  reprise_en_main boolean not null default false,
  non_lu boolean not null default false,
  dernier_message_le timestamptz,
  unique (client_id, numero_id)                                            -- règle 10
);
create index conversations_numero on conversations (numero_id, dernier_message_le desc);
create index conversations_commande on conversations (commande_id) where commande_id is not null;

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  auteur auteur_message not null,
  type text not null default 'texte'
    check (type in ('texte', 'bouton', 'vocal', 'media', 'position', 'modele')),
  contenu text,                                    -- vocal ou média : chemin du fichier stocké
  boutons text[],
  transcription text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  statut_envoi text check (statut_envoi in ('en_file', 'envoye', 'lu', 'echec')),
  ref_externe text,                                -- id du message chez WAHA
  cle_idempotence text unique,                     -- reçu : waha:<session>:<id du message>
  cree_le timestamptz not null default now()
);
create index messages_conversation on messages (conversation_id, cree_le);

-- =====================================================================
-- Cohérence : un client, un numéro et une commande de la même boutique
-- =====================================================================
create function technique.verifier_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.clients c join public.numeros_whatsapp n on n.boutique_id = c.boutique_id
    where c.id = new.client_id and n.id = new.numero_id
  ) then
    raise exception 'client et numéro de boutiques différentes' using errcode = '23514';
  end if;
  if new.commande_id is not null and not exists (
    select 1 from public.commandes o where o.id = new.commande_id and o.client_id = new.client_id
  ) then
    raise exception 'commande d''un autre client' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger konfirm_verifier_conversation
  before insert or update of client_id, numero_id, commande_id on conversations
  for each row execute function technique.verifier_conversation();

-- =====================================================================
-- Fonctions d'aide pour la RLS
-- =====================================================================
create function technique.organisation_numero(p_numero uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.numeros_whatsapp n join public.boutiques b on b.id = n.boutique_id
  where n.id = p_numero
$$;
create function technique.organisation_conversation(p_conversation uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select b.organisation_id from public.conversations c
  join public.numeros_whatsapp n on n.id = c.numero_id
  join public.boutiques b on b.id = n.boutique_id
  where c.id = p_conversation
$$;
revoke all on function technique.verifier_conversation(), technique.organisation_numero(uuid),
  technique.organisation_conversation(uuid) from public;
grant execute on function technique.organisation_numero(uuid),
  technique.organisation_conversation(uuid) to authenticated;

-- =====================================================================
-- Accès et RLS. Les numéros se gèrent avec les droits de configuration ; conversations et
-- messages avec ceux des commandes. L'état de connexion et les messages reçus sont écrits par
-- l'API (webhook WAHA) et le worker, jamais depuis le navigateur. Aucune suppression.
-- =====================================================================
alter table numeros_whatsapp enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
revoke all on numeros_whatsapp, conversations, messages from anon, authenticated;

grant select (id, boutique_id, libelle, numero, mode, statut, plafond_jour, delai_min_s,
  delai_max_s, montee_en_charge_jour, sante, session_waha, connecte_le) on numeros_whatsapp to authenticated;
grant insert (boutique_id, libelle, numero) on numeros_whatsapp to authenticated;
grant update (libelle, statut, plafond_jour, delai_min_s, delai_max_s) on numeros_whatsapp to authenticated;
create policy numeros_whatsapp_lire on numeros_whatsapp for select to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.voir'));
create policy numeros_whatsapp_ajouter on numeros_whatsapp for insert to authenticated
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));
create policy numeros_whatsapp_modifier on numeros_whatsapp for update to authenticated
  using (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'))
  with check (technique.a_droit(technique.organisation_boutique(boutique_id), 'configuration.modifier'));

grant select on conversations to authenticated;
grant update (reprise_en_main, non_lu) on conversations to authenticated;
create policy conversations_lire on conversations for select to authenticated
  using (technique.a_droit(technique.organisation_numero(numero_id), 'commandes.voir'));
create policy conversations_modifier on conversations for update to authenticated
  using (technique.a_droit(technique.organisation_numero(numero_id), 'commandes.gerer'))
  with check (technique.a_droit(technique.organisation_numero(numero_id), 'commandes.gerer'));

grant select on messages to authenticated;
create policy messages_lire on messages for select to authenticated
  using (technique.a_droit(technique.organisation_conversation(conversation_id), 'commandes.voir'));

-- =====================================================================
-- Fichiers reçus (vocaux, photos) : seau privé de Supabase Storage, lu par l'API seule.
-- Le schéma storage n'existe que sur Supabase (pas dans la base de test).
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('whatsapp', 'whatsapp', false)
    on conflict (id) do nothing;
  end if;
end $$;
