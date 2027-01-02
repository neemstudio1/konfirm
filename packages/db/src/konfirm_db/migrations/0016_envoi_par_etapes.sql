-- 0016 · Envoi WhatsApp par étapes (chantier des files, 1er janv. 2027).
-- Les gestes d'un envoi (vu, en ligne, en train d'écrire…, envoi) ont des heures fixes, tirées une
-- fois : la tâche joue ceux qui sont dus, puis rend sa place jusqu'au suivant, au lieu d'attendre
-- sur place. Le plan restant vit avec le message en file ; « hors ligne », prévu 10 à 60 s après
-- l'envoi (règle 26), vit sur le numéro, car le message a alors quitté la file.

alter table file_envoi add column gestes jsonb
  check (gestes is null or jsonb_typeof(gestes) = 'array');    -- [{action, a}], null : pas commencé
alter table numeros_whatsapp add column hors_ligne_a timestamptz;  -- règle 26, après un envoi
