-- 0014 · Règles d'envoi du 1er janv. 2027 (17 règles modifiées sur 55).
-- Aucune table ni colonne nouvelle : seules deux listes de valeurs permises changent.
--   - 8 paliers de chauffe au lieu de 6 : J0 · J1-3 · J4-7 · J8-10 · J11-17 · J18-29 · J30-59 ·
--     J60 et plus (règles 1 et 3).
--   - Relances : « relance » (2 h après le dernier message d'un client qui a déjà répondu,
--     règle 41b) et « humain_4h » (4 h sans réponse : « À traiter » et appel, règles 40 et 41f)
--     remplacent rappel_2h et relance_4h, gardés pour l'historique (jamais réécrit).

-- =====================================================================
-- numeros_whatsapp.palier : 0 à 7
-- =====================================================================
alter table numeros_whatsapp drop constraint numeros_whatsapp_palier_check;
-- Un palier atteint garde le même âge : 1 (J4) → 2, 2 (J7) → 2, 3 (J11) → 4, 4 (J31) → 6,
-- 5 (J61) → 7. Le palier ne dépasse jamais celui de l'âge (règle 5, calculée dans le code).
update numeros_whatsapp set palier = case palier
  when 1 then 2 when 2 then 2 when 3 then 4 when 4 then 6 when 5 then 7 else palier end;
alter table numeros_whatsapp add constraint numeros_whatsapp_palier_check
  check (palier between 0 and 7);

-- =====================================================================
-- relances_planifiees.type
-- =====================================================================
alter table relances_planifiees drop constraint relances_planifiees_type_check;
alter table relances_planifiees add constraint relances_planifiees_type_check
  check (type in ('relance', 'humain_4h', 'report', 'rappel_2h', 'relance_4h'));
-- Celles qui attendent encore suivent les nouvelles règles : le rappel de 2 h devient la relance
-- (41b) ; la relance d'un client qui n'a jamais répondu n'existe plus (39) : un humain appelle.
update relances_planifiees set type = 'relance'
  where type = 'rappel_2h' and envoyee_le is null and annulee_le is null;
update relances_planifiees set type = 'humain_4h'
  where type = 'relance_4h' and envoyee_le is null and annulee_le is null;
