-- 0015 · Supprimer un numéro WhatsApp.
-- Le numéro disparaît de l'écran et sa session WAHA est effacée, mais sa ligne reste : ses
-- conversations et ses messages sont des faits, jamais supprimés (CLAUDE.md 0.3). Le même
-- numéro peut être rajouté plus tard : c'est une nouvelle ligne, qui chauffe depuis le début.

alter table numeros_whatsapp drop constraint numeros_whatsapp_statut_check;
alter table numeros_whatsapp add constraint numeros_whatsapp_statut_check
  check (statut in ('connecte', 'deconnecte', 'en_attente', 'pause', 'supprime'));
alter table numeros_whatsapp add column supprime_le timestamptz;
alter table numeros_whatsapp add constraint numeros_whatsapp_supprime_le
  check ((statut = 'supprime') = (supprime_le is not null));

-- Un seul numéro actif par (boutique, numéro) : les numéros supprimés ne comptent plus.
alter table numeros_whatsapp drop constraint numeros_whatsapp_boutique_id_numero_key;
create unique index numeros_whatsapp_un_actif on numeros_whatsapp (boutique_id, numero)
  where statut <> 'supprime';

-- Même droit que pour déconnecter (configuration.modifier, règle RLS de 0011).
grant select (supprime_le) on numeros_whatsapp to authenticated;
grant update (supprime_le) on numeros_whatsapp to authenticated;
