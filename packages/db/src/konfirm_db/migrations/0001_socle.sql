-- 0001 · Socle : extension, 13 types énumérés, référentiel des 27 niches.
-- Les types et les niches viennent de docs/schema.sql. Aucune table métier ici.

create extension if not exists pgcrypto;

create type role_membre as enum ('proprietaire','administrateur','media_buyer','logistique','confirmatrice','livreur');
create type statut_commande as enum ('nouvelle','contactee','discussion','a_traiter','confirmee','reportee','liste_attente','injoignable','annulee','envoyee','en_livraison','livree','refusee');
create type statut_fiche as enum ('test','valide','a_commander','transit','vente','pause','arrete');
create type phase_produit as enum ('test','catalogue','rejete');
create type verdict_test as enum ('cours','prolonge','valide','rejete');
create type mode_transport as enum ('avion','bateau');
create type type_compte as enum ('mobile_money','banque');
create type sens_mouvement as enum ('entree','sortie','virement');
create type source_donnee as enum ('auto','saisie','import','agent');
create type mode_whatsapp as enum ('qr','cloud');
create type auteur_message as enum ('client','agent','humain','systeme');
create type colonne_action as enum ('afaire','encours','plustard','fait');
create type urgence as enum ('urgent','important','normal');

create table niches (                                      -- référentiel global (27)
  id smallint primary key,
  nom text not null unique,
  illustration text not null,                              -- clé du composant NicheArt
  teinte smallint not null
);

insert into niches (id, nom, illustration, teinte) values
 (1,'Auto et Moto','auto',215),(2,'Santé et Bien-être','sante',350),(3,'Beauté et Soins personnels','beaute',330),
 (4,'Mode et Accessoires','mode',280),(5,'Technologie et Gadgets','tech',200),(6,'Maison et Décoration','maison',25),
 (7,'Cuisine et Alimentation','cuisine',12),(8,'Entretien et Nettoyage','entretien',185),(9,'Salle de bain et Hygiène','salle-de-bain',195),
 (10,'Bébés et Petite enfance','bebes',45),(11,'Maternité et Grossesse','maternite',340),(12,'Parents et Famille','famille',260),
 (13,'Sport et Fitness','sport',228),(14,'Sommeil et Confort','sommeil',250),(15,'Seniors et Mobilité','seniors',160),
 (16,'Voyage et Mobilité','voyage',205),(17,'Sécurité et Protection','securite',222),(18,'Bricolage et Outillage','bricolage',35),
 (19,'Création de Contenu','contenu',300),(20,'Jeux et Divertissement','jeux',268),(21,'Bureau et Business','bureau',210),
 (22,'Agriculture, Jardin et Élevage','agriculture',120),(23,'Anti-nuisibles','anti-nuisibles',80),(24,'Couple et Intimité','couple',345),
 (25,'Animaux de compagnie','animaux',28),(26,'Éducation et Apprentissage','education',240),(27,'Énergie et Autonomie','energie',140);

-- Lecture seule pour les personnes connectées ; rien pour les visiteurs.
alter table niches enable row level security;
revoke all on niches from anon, authenticated;
grant select on niches to authenticated;
create policy niches_lecture on niches for select to authenticated using (true);
