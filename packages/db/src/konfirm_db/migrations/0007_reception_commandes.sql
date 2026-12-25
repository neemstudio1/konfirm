-- 0007 · Réception des commandes Shopify (J05, suite de 0006).
-- - clients.telephone peut être vide : une commande au numéro mal formé est quand même créée,
--   marquée « numéro invalide » (test demandé par la fiche J05).
-- - commandes.shopify_modifiee_le : date de la dernière version Shopify appliquée. Shopify ne
--   garantit pas l'ordre des webhooks : une version plus ancienne n'écrase jamais une plus récente.
-- - Temps réel : les nouvelles commandes sont poussées aux écrans (Supabase Realtime, avec la RLS).

alter table clients alter column telephone drop not null;  -- le contrôle E.164 reste s'il est rempli

alter table commandes add column shopify_modifiee_le timestamptz;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table commandes;
  end if;
end $$;
