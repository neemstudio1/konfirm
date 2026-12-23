-- 0003 · Comptes, équipe et rôles (J03).
-- Tables conformes au diagramme validé le 23 déc. 2026 : docs/diagrammes/j03.mmd.
-- Les fonctions d'aide vivent dans « technique », que l'API de Supabase n'expose pas :
-- le navigateur ne peut pas les appeler, seule l'API Python le peut.

-- =====================================================================
-- Tables
-- =====================================================================
create table organisations (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  forfait text not null default 'starter',
  fuseau text not null default 'Africa/Abidjan',
  debut_semaine smallint not null default 3,               -- 3 = mercredi
  devise_affichage text not null default 'XOF',
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()            -- mis à jour par déclencheur
);

create table utilisateurs (
  id uuid primary key references auth.users(id),           -- = auth.users.id
  email text not null unique,
  nom text,
  photo_url text,                                          -- photo Google si disponible
  langue text not null default 'fr',
  cree_le timestamptz not null default now()
);

-- Classe d'association entre utilisateurs et organisations.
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
create index membres_utilisateur on membres (utilisateur_id);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  email text not null,
  role role_membre not null,
  jeton_hash text not null unique,
  expire_le timestamptz not null,
  acceptee_le timestamptz,
  cree_par uuid not null references utilisateurs(id),      -- qui a invité
  cree_le timestamptz not null default now()
);
-- Une seule invitation en attente par adresse et par organisation.
create unique index invitations_en_attente
  on invitations (organisation_id, lower(email)) where acceptee_le is null;

create table journal_audit (
  id bigserial primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  utilisateur_id uuid references utilisateurs(id),          -- qui ; vide pour l'agent ou le système
  acteur text not null default 'humain',                    -- humain | agent | systeme | livreur
  action text not null,
  objet_type text not null,
  objet_id uuid,
  avant jsonb,
  apres jsonb,
  cree_le timestamptz not null default now()
);
create index journal_audit_organisation on journal_audit (organisation_id, cree_le desc);

-- =====================================================================
-- Déclencheurs
-- =====================================================================
create function technique.maj_modifie_le() returns trigger
language plpgsql as $$
begin
  new.modifie_le := now();
  return new;
end $$;

create trigger organisations_modifie_le before update on organisations
  for each row execute function technique.maj_modifie_le();

-- Initiales à partir d'un nom (« Awa Koné » → « AK ») ou d'une adresse e-mail.
create function technique.initiales(texte text) returns text
language sql immutable as $$
  select upper(left(string_agg(left(mot, 1), '' order by ordre), 2))
  from regexp_split_to_table(trim(split_part(coalesce(texte, ''), '@', 1)), '[\s._-]+')
       with ordinality as m(mot, ordre)
  where mot <> ''
$$;

-- La ligne « utilisateurs » suit le compte Supabase, que l'inscription se fasse
-- par e-mail ou avec Google (nom et photo repris de Google si disponibles).
create function technique.suivre_compte() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nom_compte text := coalesce(meta ->> 'full_name', meta ->> 'name');
  photo text := coalesce(meta ->> 'avatar_url', meta ->> 'picture');
begin
  if new.email is null then
    return new;
  end if;
  insert into public.utilisateurs (id, email, nom, photo_url)
  values (new.id, new.email, nom_compte, photo)
  on conflict (id) do update
    set email = excluded.email,
        nom = coalesce(public.utilisateurs.nom, excluded.nom),
        photo_url = coalesce(public.utilisateurs.photo_url, excluded.photo_url);
  return new;
end $$;

create trigger konfirm_suivre_compte after insert or update of email, raw_user_meta_data
  on auth.users for each row execute function technique.suivre_compte();

-- Comptes déjà créés avant cette migration.
insert into utilisateurs (id, email, nom, photo_url)
select u.id, u.email,
       coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
       coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture')
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- =====================================================================
-- Droits par rôle : recopie de packages/db/src/konfirm_db/droits.py
-- (un test vérifie que les deux sont identiques)
-- =====================================================================
create table technique.droits_roles (
  role role_membre not null,
  droit text not null,
  primary key (role, droit)
);
insert into technique.droits_roles (role, droit) values
  ('proprietaire', 'equipe.voir'), ('administrateur', 'equipe.voir'), ('media_buyer', 'equipe.voir'),
  ('logistique', 'equipe.voir'), ('confirmatrice', 'equipe.voir'),
  ('proprietaire', 'equipe.gerer'), ('administrateur', 'equipe.gerer'),
  ('proprietaire', 'organisation.modifier'), ('administrateur', 'organisation.modifier'),
  ('proprietaire', 'audit.voir'), ('administrateur', 'audit.voir'),
  ('proprietaire', 'organisation.supprimer');

-- =====================================================================
-- Fonctions d'aide pour la RLS (security definer : elles lisent membres
-- sans repasser par sa propre RLS)
-- =====================================================================
create function technique.est_membre(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres m
    where m.organisation_id = org and m.utilisateur_id = auth.uid() and m.actif
  )
$$;

create function technique.a_droit(org uuid, droit_demande text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres m
    join technique.droits_roles d on d.role = m.role
    where m.organisation_id = org and m.utilisateur_id = auth.uid() and m.actif
      and d.droit = droit_demande
  )
$$;

create function technique.est_proprietaire(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres m
    where m.organisation_id = org and m.utilisateur_id = auth.uid() and m.actif
      and m.role = 'proprietaire'
  )
$$;

-- Vrai si l'autre utilisateur est membre actif d'une de mes organisations.
create function technique.partage_une_organisation(autre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres moi
    join public.membres lui on lui.organisation_id = moi.organisation_id
    where moi.utilisateur_id = auth.uid() and moi.actif and lui.utilisateur_id = autre
  )
$$;

-- =====================================================================
-- Opérations appelées par l'API avec le jeton de l'utilisateur
-- =====================================================================
-- Crée l'organisation et en fait de l'appelant le propriétaire, en une fois.
create function technique.creer_organisation(p_nom text, p_fuseau text, p_debut_semaine smallint)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  org uuid;
  mon_nom text;
begin
  if moi is null then
    raise exception 'non_connecte' using errcode = 'KF001';
  end if;
  select coalesce(u.nom, u.email) into mon_nom from public.utilisateurs u where u.id = moi;
  if not found then
    raise exception 'utilisateur_inconnu' using errcode = 'KF001';
  end if;
  insert into public.organisations (nom, fuseau, debut_semaine)
  values (p_nom, p_fuseau, p_debut_semaine)
  returning id into org;
  insert into public.membres (organisation_id, utilisateur_id, role, initiales)
  values (org, moi, 'proprietaire', technique.initiales(mon_nom));
  return org;
end $$;

-- Rattache l'appelant à l'organisation de l'invitation. Refus si l'adresse du
-- compte (e-mail ou Google) n'est pas celle de l'invitation.
create function technique.accepter_invitation(p_jeton_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  mon_email text := auth.jwt() ->> 'email';
  inv public.invitations%rowtype;
  mon_nom text;
begin
  if moi is null then
    raise exception 'non_connecte' using errcode = 'KF001';
  end if;
  select * into inv from public.invitations where jeton_hash = p_jeton_hash for update;
  if not found then
    raise exception 'invitation_inconnue' using errcode = 'KF002';
  end if;
  if inv.acceptee_le is not null then
    raise exception 'invitation_deja_utilisee' using errcode = 'KF003';
  end if;
  if inv.expire_le <= now() then
    raise exception 'invitation_expiree' using errcode = 'KF004';
  end if;
  if mon_email is null or lower(mon_email) <> lower(inv.email) then
    raise exception 'invitation_autre_adresse' using errcode = 'KF005';
  end if;
  select coalesce(u.nom, u.email) into mon_nom from public.utilisateurs u where u.id = moi;
  insert into public.membres (organisation_id, utilisateur_id, role, initiales)
  values (inv.organisation_id, moi, inv.role, technique.initiales(mon_nom))
  on conflict (organisation_id, utilisateur_id)
    do update set role = excluded.role, actif = true;
  update public.invitations set acceptee_le = now() where id = inv.id;
  return inv.organisation_id;
end $$;

-- Écrit une ligne du journal au nom de l'appelant, s'il est membre actif.
create function technique.journaliser(
  p_organisation uuid, p_action text, p_objet_type text, p_objet_id uuid,
  p_avant jsonb, p_apres jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not technique.est_membre(p_organisation) then
    raise exception 'pas_membre' using errcode = 'KF006';
  end if;
  insert into public.journal_audit
    (organisation_id, utilisateur_id, acteur, action, objet_type, objet_id, avant, apres)
  values (p_organisation, auth.uid(), 'humain', p_action, p_objet_type, p_objet_id, p_avant, p_apres);
end $$;

revoke all on all functions in schema technique from public;
grant usage on schema technique to authenticated;
grant execute on function
  technique.est_membre(uuid), technique.a_droit(uuid, text), technique.est_proprietaire(uuid),
  technique.partage_une_organisation(uuid), technique.initiales(text),
  technique.creer_organisation(text, text, smallint), technique.accepter_invitation(text),
  technique.journaliser(uuid, text, text, uuid, jsonb, jsonb)
to authenticated;

-- =====================================================================
-- Accès et RLS. Le navigateur et l'API (rôle authenticated) passent par ces règles.
-- Aucune suppression : on désactive un membre, on fait expirer une invitation.
-- =====================================================================
alter table organisations enable row level security;
alter table utilisateurs enable row level security;
alter table membres enable row level security;
alter table invitations enable row level security;
alter table journal_audit enable row level security;

revoke all on organisations, utilisateurs, membres, invitations, journal_audit from anon, authenticated;
grant select on organisations, utilisateurs, membres, invitations, journal_audit to authenticated;
grant update (nom, fuseau, debut_semaine, devise_affichage) on organisations to authenticated;
grant update (nom, photo_url, langue) on utilisateurs to authenticated;
grant update (role, actif, initiales) on membres to authenticated;
grant insert (organisation_id, email, role, jeton_hash, expire_le, cree_par) on invitations to authenticated;
grant update (jeton_hash, expire_le) on invitations to authenticated;

create policy organisations_lire on organisations for select to authenticated
  using (technique.est_membre(id));
create policy organisations_modifier on organisations for update to authenticated
  using (technique.a_droit(id, 'organisation.modifier'))
  with check (technique.a_droit(id, 'organisation.modifier'));

create policy utilisateurs_lire on utilisateurs for select to authenticated
  using (id = (select auth.uid()) or technique.partage_une_organisation(id));
create policy utilisateurs_modifier on utilisateurs for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Chacun voit ses propres appartenances ; l'équipe entière demande « equipe.voir ».
create policy membres_lire on membres for select to authenticated
  using (utilisateur_id = (select auth.uid()) or technique.a_droit(organisation_id, 'equipe.voir'));
-- Seul le propriétaire touche au rôle de propriétaire (le donner, le modifier, le retirer).
create policy membres_modifier on membres for update to authenticated
  using (technique.a_droit(organisation_id, 'equipe.gerer')
         and (role <> 'proprietaire' or technique.est_proprietaire(organisation_id)))
  with check (technique.a_droit(organisation_id, 'equipe.gerer')
              and (role <> 'proprietaire' or technique.est_proprietaire(organisation_id)));

create policy invitations_lire on invitations for select to authenticated
  using (technique.a_droit(organisation_id, 'equipe.gerer'));
create policy invitations_creer on invitations for insert to authenticated
  with check (technique.a_droit(organisation_id, 'equipe.gerer')
              and cree_par = (select auth.uid())
              and (role <> 'proprietaire' or technique.est_proprietaire(organisation_id)));
create policy invitations_renouveler on invitations for update to authenticated
  using (technique.a_droit(organisation_id, 'equipe.gerer') and acceptee_le is null)
  with check (technique.a_droit(organisation_id, 'equipe.gerer'));

create policy journal_lire on journal_audit for select to authenticated
  using (technique.a_droit(organisation_id, 'audit.voir'));
