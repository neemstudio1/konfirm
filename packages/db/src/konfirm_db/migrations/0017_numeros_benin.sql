-- 0017 · Numéros du Bénin au format à 10 chiffres.
-- Depuis le 30 nov. 2024, un numéro béninois a 10 chiffres : « 01 » devant l'ancien numéro à 8
-- chiffres. WhatsApp désigne encore les comptes par l'ancien numéro ; Konfirm garde désormais
-- toujours le nouveau (konfirm_integrations.telephone). Les clients déjà enregistrés avec
-- l'ancien numéro passent au nouveau, pour qu'un même client ne soit jamais enregistré deux fois.
-- Seul le format change : aucun client, aucune commande, aucun message n'est supprimé.

update clients c set telephone = '+22901' || substr(c.telephone, 5)
where c.telephone ~ '^\+229[0-9]{8}$'
  and not exists (select 1 from clients d where d.boutique_id = c.boutique_id
                  and d.telephone = '+22901' || substr(c.telephone, 5));

update liste_noire l set telephone = '+22901' || substr(l.telephone, 5)
where l.telephone ~ '^\+229[0-9]{8}$'
  and not exists (select 1 from liste_noire m where m.organisation_id = l.organisation_id
                  and m.telephone = '+22901' || substr(l.telephone, 5));
