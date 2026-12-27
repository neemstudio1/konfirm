"""J04 : configuration du business. Chaque requête est limitée à l'organisation courante
(en plus de la RLS, qui laisse voir toutes les organisations dont on est membre)."""

import json
from datetime import date
from decimal import Decimal
from typing import Annotated, Any, Literal, LiteralString
from uuid import UUID
from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException, status
from konfirm_chiffres.commandes import STATUTS_CONFIRMES, taux_confirmation, taux_livraison
from konfirm_chiffres.couts import Agence, CoutMarche, couts_pays
from konfirm_db.droits import Droit
from psycopg import sql
from pydantic import AfterValidator, BaseModel, Field

from konfirm_api.erreurs import traduire_erreurs_bd
from konfirm_api.routes.commandes import PAYS_COMMANDE
from konfirm_api.securite import Connexion, Membre, bd, exige_droit, journaliser

routeur = APIRouter()

Requete = LiteralString | sql.SQL | sql.Composed

Voir = Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_VOIR))]
Modifier = Annotated[Membre, Depends(exige_droit(Droit.CONFIGURATION_MODIFIER))]
VoirTresorerie = Annotated[Membre, Depends(exige_droit(Droit.TRESORERIE_VOIR))]
GererTresorerie = Annotated[Membre, Depends(exige_droit(Droit.TRESORERIE_GERER))]
Bd = Annotated[Connexion, Depends(bd)]

Montant = Annotated[int, Field(ge=0, le=100_000_000_000)]
Pourcentage = Annotated[Decimal, Field(ge=0, le=100, max_digits=5, decimal_places=2)]
INTROUVABLE = HTTPException(status.HTTP_404_NOT_FOUND, "Introuvable")


async def lignes(cx: Connexion, requete: Requete, params: tuple[Any, ...]) -> list[dict[str, Any]]:
    return await (await cx.execute(requete, params)).fetchall()


async def une(cx: Connexion, requete: Requete, params: tuple[Any, ...]) -> dict[str, Any]:
    ligne = await (await cx.execute(requete, params)).fetchone()
    if ligne is None:
        raise INTROUVABLE
    return ligne


def affectations(champs: dict[str, Any]) -> sql.Composed:
    return sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(c)) for c in champs)


async def inserer(cx: Connexion, table: str, champs: dict[str, Any]) -> dict[str, Any]:
    """INSERT des colonnes données ; les noms viennent des modèles pydantic, pas de la requête."""
    requete = sql.SQL("insert into {} ({}) values ({}) returning id").format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, champs)),
        sql.SQL(", ").join(sql.Placeholder() * len(champs)),
    )
    return await une(cx, requete, tuple(champs.values()))


async def verifier_marche(cx: Connexion, membre: Membre, marche_id: UUID) -> None:
    """Le marché doit appartenir à l'organisation courante."""
    await une(
        cx,
        "select 1 from marches where id = %s and organisation_id = %s",
        (marche_id, membre.organisation_id),
    )


async def modifier(
    cx: Connexion,
    membre: Membre,
    table: str,
    objet: str,
    objet_id: UUID,
    champs: dict[str, Any],
    filtre: sql.SQL,
) -> None:
    """UPDATE des seules colonnes envoyées, limité à l'organisation courante."""
    if not champs:
        return
    avant = await une(
        cx,
        sql.SQL("select * from {} t where t.id = %s and ").format(sql.Identifier(table)) + filtre,
        (objet_id, membre.organisation_id),
    )
    requete = (
        sql.SQL("update {} t set {} where t.id = %s and ").format(
            sql.Identifier(table), affectations(champs)
        )
        + filtre
        + sql.SQL(" returning t.id")
    )
    async with traduire_erreurs_bd():
        ligne = await (
            await cx.execute(requete, (*champs.values(), objet_id, membre.organisation_id))
        ).fetchone()
    if ligne is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ton rôle ne permet pas cette action")
    await journaliser(
        cx, membre, "modifier", objet, objet_id, {c: avant.get(c) for c in champs}, champs
    )


PAR_ORGANISATION = sql.SQL("t.organisation_id = %s")
PAR_MARCHE = sql.SQL("t.marche_id in (select id from marches where organisation_id = %s)")


# --- Marchés -------------------------------------------------------------------


@routeur.get("/pays")
async def pays_disponibles(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    """Les 15 pays, avec ceux déjà créés par l'organisation."""
    return await lignes(
        cx,
        "select r.code, r.nom, r.devise, r.fuseau, r.indicatif, r.langue,"
        " exists (select 1 from marches m where m.code = r.code and m.organisation_id = %s)"
        " as deja_cree from technique.marches_reference r order by r.ordre",
        (membre.organisation_id,),
    )


@routeur.get("/marches")
async def marches(membre: Voir, cx: Bd, actifs: bool = False) -> list[dict[str, Any]]:
    """`actifs=true` : la liste des filtres et de la carte (marchés en pause exclus)."""
    return await lignes(
        cx,
        "select m.id, m.code, m.nom, m.actif, m.langue, m.devise, m.taux_vers_xof, m.fuseau,"
        " m.indicatif, m.villes from marches m"
        " join technique.marches_reference r using (code)"
        " where m.organisation_id = %s and (m.actif or not %s) order by r.ordre",
        (membre.organisation_id, actifs),
    )


@routeur.get("/marches/activite")
async def activite_marches(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    """Colonnes « Cmd » et « Confirmation » de l'écran Marchés, hors commandes de test."""
    curseur = await cx.execute(
        f"select {PAYS_COMMANDE} as code, count(*)::int as commandes,"  # noqa: S608 (texte fixe)
        " count(*) filter (where c.statut::text = any(%s))::int as confirmees"
        " from commandes c join boutiques b on b.id = c.boutique_id"
        " where b.organisation_id = %s and not c.en_test group by 1",
        (sorted(STATUTS_CONFIRMES), membre.organisation_id),
    )
    return [
        {**r, "taux_confirmation": taux_confirmation(r["commandes"], r["confirmees"])}
        for r in await curseur.fetchall()
        if r["code"] is not None
    ]


Taux = Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=6)]


def fuseau_connu(v: str | None) -> str | None:
    if v is not None and v not in available_timezones():
        raise ValueError("Fuseau inconnu")
    return v


class NouveauMarche(BaseModel):
    """N'importe quel pays du référentiel mondial ; devise, fuseau et indicatif s'en déduisent."""

    code: str = Field(pattern="^[A-Z]{2}$")
    langue: Literal["fr", "en"] | None = None
    taux_vers_xof: Taux | None = None


@routeur.post("/marches", status_code=status.HTTP_201_CREATED)
async def creer_marche(corps: NouveauMarche, membre: Modifier, cx: Bd) -> dict[str, Any]:
    async with traduire_erreurs_bd(doublon="Ce pays est déjà dans tes marchés"):
        ligne = await une(
            cx,
            "insert into marches (organisation_id, code, langue, taux_vers_xof)"
            " values (%s, %s, %s, coalesce(%s, 1)) returning id",
            (membre.organisation_id, corps.code, corps.langue, corps.taux_vers_xof),
        )
    await journaliser(
        cx, membre, "creer", "marche", ligne["id"], None, corps.model_dump(exclude_none=True)
    )
    return ligne


class MarcheModifie(BaseModel):
    actif: bool | None = None
    langue: Literal["fr", "en"] | None = None
    taux_vers_xof: Taux | None = None
    fuseau: Annotated[str | None, AfterValidator(fuseau_connu)] = None
    villes: list[Annotated[str, Field(min_length=1, max_length=80)]] | None = None


@routeur.patch("/marches/{marche_id}")
async def modifier_marche(
    marche_id: UUID, corps: MarcheModifie, membre: Modifier, cx: Bd
) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    await modifier(cx, membre, "marches", "marche", marche_id, champs, PAR_ORGANISATION)
    return {"ok": True}


# --- Coûts par marché -------------------------------------------------------------


@routeur.get("/couts-marche")
async def couts_marche(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    return await lignes(
        cx,
        "select c.id, c.marche_id, m.code, c.livraison, c.colis_refuse, c.commission_pct,"
        " c.valide_depuis from couts_marche c join marches m on m.id = c.marche_id"
        " where m.organisation_id = %s order by m.code, c.valide_depuis desc",
        (membre.organisation_id,),
    )


class NouveauCout(BaseModel):
    marche_id: UUID
    livraison: Montant
    colis_refuse: Montant
    commission_pct: Pourcentage = Decimal(0)
    valide_depuis: date | None = None


@routeur.post("/couts-marche", status_code=status.HTTP_201_CREATED)
async def creer_cout(corps: NouveauCout, membre: Modifier, cx: Bd) -> dict[str, Any]:
    """Un nouveau tarif à partir d'une date : l'ancien reste pour l'historique."""
    await verifier_marche(cx, membre, corps.marche_id)
    async with traduire_erreurs_bd(doublon="Un tarif existe déjà à cette date : modifie-le"):
        ligne = await une(
            cx,
            "insert into couts_marche (marche_id, livraison, colis_refuse, commission_pct,"
            " valide_depuis) values (%s, %s, %s, %s, coalesce(%s, current_date)) returning id",
            (
                corps.marche_id,
                corps.livraison,
                corps.colis_refuse,
                corps.commission_pct,
                corps.valide_depuis,
            ),
        )
    await journaliser(cx, membre, "creer", "cout_marche", ligne["id"], None, corps.model_dump())
    return ligne


class CoutModifie(BaseModel):
    livraison: Montant | None = None
    colis_refuse: Montant | None = None
    commission_pct: Pourcentage | None = None


@routeur.patch("/couts-marche/{cout_id}")
async def modifier_cout(
    cout_id: UUID, corps: CoutModifie, membre: Modifier, cx: Bd
) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    await modifier(cx, membre, "couts_marche", "cout_marche", cout_id, champs, PAR_MARCHE)
    return {"ok": True}


@routeur.get("/couts-pays")
async def couts_par_pays(membre: Voir, cx: Bd, le: date | None = None) -> list[dict[str, Any]]:
    """Ce que coûte une commande dans chaque marché, agence active comprise (couts_pays)."""
    jour = le or date.today()  # noqa: DTZ011
    les_marches = await marches(membre, cx)
    couts = [
        CoutMarche(
            c["marche_id"],
            c["livraison"],
            c["colis_refuse"],
            c["commission_pct"],
            c["valide_depuis"],
        )  # fmt: skip
        for c in await couts_marche(membre, cx)
    ]
    agences = [
        Agence(
            a["id"],
            a["marche_id"],
            a["active"],
            a["cree_le"],
            a["livraison"],
            a["colis_refuse"],
            a["commission_pct"],
            a["frais_par_commande"],
        )  # fmt: skip
        for a in await liste_agences(membre, cx)
    ]
    resultat = []
    for m in les_marches:
        c = couts_pays(m["id"], couts, agences, jour)
        resultat.append(
            {
                "marche_id": m["id"],
                "code": m["code"],
                "livraison": c.livraison,
                "colis_refuse": c.colis_refuse,
                "commission_pct": c.commission_pct,
                "source": c.source,
                "agence_id": c.agence_id,
            }
        )
    return resultat


# --- Agences -------------------------------------------------------------------------


@routeur.get("/agences")
async def liste_agences(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    return await lignes(
        cx,
        "select a.*, m.code as marche from agences a join marches m on m.id = a.marche_id"
        " where m.organisation_id = %s order by m.code, a.cree_le",
        (membre.organisation_id,),
    )


class ChampsAgence(BaseModel):
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    type: Literal["agence", "equipe"] | None = None
    contact: str | None = Field(default=None, max_length=300)
    delai_reversement_jours: int | None = Field(default=None, ge=0, le=365)
    stockage_par_unite_mois: Montant | None = None
    livraison: Montant | None = None
    colis_refuse: Montant | None = None
    commission_pct: Pourcentage | None = None
    frais_par_commande: Montant | None = None
    active: bool | None = None


class NouvelleAgence(ChampsAgence):
    marche_id: UUID
    nom: str = Field(min_length=1, max_length=120)


@routeur.post("/agences", status_code=status.HTTP_201_CREATED)
async def creer_agence(corps: NouvelleAgence, membre: Modifier, cx: Bd) -> dict[str, Any]:
    await verifier_marche(cx, membre, corps.marche_id)
    champs = corps.model_dump(exclude_none=True)
    async with traduire_erreurs_bd():
        ligne = await inserer(cx, "agences", champs)
    await journaliser(cx, membre, "creer", "agence", ligne["id"], None, champs)
    return ligne


@routeur.patch("/agences/{agence_id}")
async def modifier_agence(
    agence_id: UUID, corps: ChampsAgence, membre: Modifier, cx: Bd
) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    await modifier(cx, membre, "agences", "agence", agence_id, champs, PAR_MARCHE)
    return {"ok": True}


# --- Transitaires ----------------------------------------------------------------------


@routeur.get("/transitaires")
async def transitaires(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    return await lignes(
        cx,
        "select * from transitaires where organisation_id = %s order by cree_le",
        (membre.organisation_id,),
    )


class ChampsTransitaire(BaseModel):
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    pays_depart: str | None = Field(default=None, min_length=1, max_length=80)
    contact: str | None = Field(default=None, max_length=300)
    marches: list[Annotated[str, Field(pattern="^[A-Z]{2}$")]] | None = None
    avion_prix_kg: Montant | None = None
    avion_jours: int | None = Field(default=None, ge=0, le=365)
    bateau_prix_cbm: Montant | None = None
    bateau_jours: int | None = Field(default=None, ge=0, le=365)
    note: str | None = Field(default=None, max_length=1000)


class NouveauTransitaire(ChampsTransitaire):
    nom: str = Field(min_length=1, max_length=120)
    pays_depart: str = Field(min_length=1, max_length=80)


@routeur.post("/transitaires", status_code=status.HTTP_201_CREATED)
async def creer_transitaire(corps: NouveauTransitaire, membre: Modifier, cx: Bd) -> dict[str, Any]:
    champs = {"organisation_id": membre.organisation_id, **corps.model_dump(exclude_none=True)}
    async with traduire_erreurs_bd():
        ligne = await inserer(cx, "transitaires", champs)
    await journaliser(cx, membre, "creer", "transitaire", ligne["id"], None, champs)
    return ligne


@routeur.patch("/transitaires/{transitaire_id}")
async def modifier_transitaire(
    transitaire_id: UUID, corps: ChampsTransitaire, membre: Modifier, cx: Bd
) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    await modifier(
        cx, membre, "transitaires", "transitaire", transitaire_id, champs, PAR_ORGANISATION
    )
    return {"ok": True}


# --- Boutiques ------------------------------------------------------------------------------
# Une boutique = une boutique Shopify. Sa connexion (état, jetons, autorisations) est écrite par
# les routes /shopify, jamais ici ; ses marchés sont dans boutique_marches.


@routeur.get("/boutiques")
async def boutiques(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    """Jamais les jetons : la base ne les laisse pas lire à ce rôle."""
    return await lignes(
        cx,
        "select b.id, b.nom, b.initiales, b.domaine_shopify, b.etat, b.autorisations,"
        " b.connectee_le, b.deconnectee_le, b.cree_le,"
        " array(select m.code from boutique_marches bm join marches m on m.id = bm.marche_id"
        "  where bm.boutique_id = b.id order by m.code) as marches"
        " from boutiques b where b.organisation_id = %s order by b.cree_le",
        (membre.organisation_id,),
    )


Domaine = Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]*\.myshopify\.com$", max_length=120)]
CodePays = Annotated[str, Field(pattern="^[A-Z]{2}$")]


@routeur.get("/boutiques/activite")
async def activite_boutiques(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    """Chiffres des cartes de l'écran Boutiques, hors commandes de test."""
    curseur = await cx.execute(
        "select c.boutique_id, count(*)::int as commandes,"
        " count(*) filter (where c.statut::text = any(%s))::int as confirmees,"
        " count(*) filter (where c.statut = 'livree')::int as livrees,"
        " max(c.recue_le) as derniere"
        " from commandes c join boutiques b on b.id = c.boutique_id"
        " where b.organisation_id = %s and not c.en_test group by c.boutique_id",
        (sorted(STATUTS_CONFIRMES), membre.organisation_id),
    )
    return [
        {
            **r,
            "taux_confirmation": taux_confirmation(r["commandes"], r["confirmees"]),
            "taux_livraison": taux_livraison(r["confirmees"], r["livrees"]),
        }
        for r in await curseur.fetchall()
    ]


class ChampsBoutique(BaseModel):
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    initiales: str | None = Field(default=None, max_length=4)
    marches: list[CodePays] | None = Field(default=None, max_length=15)


class NouvelleBoutique(ChampsBoutique):
    nom: str = Field(min_length=1, max_length=120)
    domaine_shopify: Domaine


async def poser_marches(cx: Connexion, membre: Membre, boutique_id: UUID, codes: list[str]) -> None:
    """Remplace les marchés de la boutique ; chaque code doit être un marché de l'organisation."""
    ids = await lignes(
        cx,
        "select id from marches where organisation_id = %s and code = any(%s)",
        (membre.organisation_id, codes),
    )
    if len(ids) != len(set(codes)):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Ajoute d'abord ce pays dans tes marchés"
        )
    await cx.execute("delete from boutique_marches where boutique_id = %s", (boutique_id,))
    for ligne in ids:
        await cx.execute(
            "insert into boutique_marches (boutique_id, marche_id) values (%s, %s)",
            (boutique_id, ligne["id"]),
        )


@routeur.post("/boutiques", status_code=status.HTTP_201_CREATED)
async def creer_boutique(corps: NouvelleBoutique, membre: Modifier, cx: Bd) -> dict[str, Any]:
    champs = {
        "organisation_id": membre.organisation_id,
        **corps.model_dump(exclude_none=True, exclude={"marches"}),
    }
    async with traduire_erreurs_bd(doublon="Cette boutique Shopify est déjà reliée à Konfirm"):
        ligne = await inserer(cx, "boutiques", champs)
        await poser_marches(cx, membre, ligne["id"], corps.marches or [])
    await journaliser(
        cx, membre, "creer", "boutique", ligne["id"], None, {**champs, "marches": corps.marches}
    )
    return ligne


@routeur.patch("/boutiques/{boutique_id}")
async def modifier_boutique(
    boutique_id: UUID, corps: ChampsBoutique, membre: Modifier, cx: Bd
) -> dict[str, bool]:
    await une(
        cx,
        "select 1 from boutiques where id = %s and organisation_id = %s",
        (boutique_id, membre.organisation_id),
    )
    champs = corps.model_dump(exclude_unset=True, exclude_none=True, exclude={"marches"})
    async with traduire_erreurs_bd():
        if champs:
            await cx.execute(
                sql.SQL("update boutiques set {} where id = %s").format(affectations(champs)),
                (*champs.values(), boutique_id),
            )
        if corps.marches is not None:
            await poser_marches(cx, membre, boutique_id, corps.marches)
    await journaliser(
        cx, membre, "modifier", "boutique", boutique_id, None, corps.model_dump(exclude_unset=True)
    )
    return {"ok": True}


# --- Comptes de trésorerie --------------------------------------------------------------------


@routeur.get("/comptes")
async def comptes(membre: VoirTresorerie, cx: Bd) -> list[dict[str, Any]]:
    return await lignes(
        cx,
        "select c.*, m.code as marche from comptes_tresorerie c"
        " join marches m on m.id = c.marche_id where m.organisation_id = %s"
        " order by m.code, c.nom",
        (membre.organisation_id,),
    )


class ChampsCompte(BaseModel):
    type: Literal["mobile_money", "banque"] | None = None
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    solde_ouverture: int | None = Field(default=None, ge=-100_000_000_000, le=100_000_000_000)
    defaut_payer: bool | None = None
    defaut_recevoir: bool | None = None
    ferme: bool | None = None


class NouveauCompte(ChampsCompte):
    marche_id: UUID
    type: Literal["mobile_money", "banque"]
    nom: str = Field(min_length=1, max_length=120)
    ferme: None = None


@routeur.post("/comptes", status_code=status.HTTP_201_CREATED)
async def creer_compte(corps: NouveauCompte, membre: GererTresorerie, cx: Bd) -> dict[str, Any]:
    await verifier_marche(cx, membre, corps.marche_id)
    champs = corps.model_dump(exclude_none=True)
    async with traduire_erreurs_bd(doublon="Ce pays a déjà un compte par défaut"):
        ligne = await inserer(cx, "comptes_tresorerie", champs)
    await journaliser(cx, membre, "creer", "compte", ligne["id"], None, champs)
    return ligne


@routeur.patch("/comptes/{compte_id}")
async def modifier_compte(
    compte_id: UUID, corps: ChampsCompte, membre: GererTresorerie, cx: Bd
) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    async with traduire_erreurs_bd(doublon="Ce pays a déjà un compte par défaut"):
        await modifier(cx, membre, "comptes_tresorerie", "compte", compte_id, champs, PAR_MARCHE)
    return {"ok": True}


# --- Réglages et objectifs ---------------------------------------------------------------------


@routeur.get("/reglages")
async def reglages(membre: Voir, cx: Bd) -> dict[str, Any]:
    return await une(
        cx, "select * from reglages where organisation_id = %s", (membre.organisation_id,)
    )


class ReglagesModifies(BaseModel):
    seuil_low: Montant | None = None
    seuil_middle: Montant | None = None
    couverture_reappro_semaines: Decimal | None = Field(
        default=None, gt=0, max_digits=4, decimal_places=1
    )
    jours_preparation: int | None = Field(default=None, ge=0, le=60)
    objectif_confirmation: Decimal | None = Field(
        default=None, ge=0, le=100, max_digits=4, decimal_places=1
    )
    objectif_livraison: Decimal | None = Field(
        default=None, ge=0, le=100, max_digits=4, decimal_places=1
    )
    seuil_confiance_agent: Decimal | None = Field(
        default=None, ge=0, le=1, max_digits=3, decimal_places=2
    )
    depense_ia_max_jour: Montant | None = None


@routeur.patch("/reglages")
async def modifier_reglages(corps: ReglagesModifies, membre: Modifier, cx: Bd) -> dict[str, bool]:
    champs = corps.model_dump(exclude_unset=True, exclude_none=True)
    if not champs:
        return {"ok": True}
    avant = await reglages(membre, cx)
    requete = sql.SQL("update reglages set {} where organisation_id = %s")
    async with traduire_erreurs_bd():
        await cx.execute(
            requete.format(affectations(champs)), (*champs.values(), membre.organisation_id)
        )
    await journaliser(
        cx, membre, "modifier", "reglages", None, {c: avant.get(c) for c in champs}, champs
    )
    return {"ok": True}


@routeur.get("/objectifs")
async def objectifs(membre: Voir, cx: Bd) -> list[dict[str, Any]]:
    return await lignes(
        cx,
        "select id, mois, benefice_vise, ca_vise_par_pays from objectifs"
        " where organisation_id = %s order by mois desc",
        (membre.organisation_id,),
    )


class Objectif(BaseModel):
    benefice_vise: Montant | None = None
    ca_vise_par_pays: dict[Annotated[str, Field(pattern="^[A-Z]{2}$")], Montant] = {}


@routeur.put("/objectifs/{mois}")
async def fixer_objectif(mois: date, corps: Objectif, membre: Modifier, cx: Bd) -> dict[str, Any]:
    """`mois` : n'importe quel jour du mois, ramené au 1er."""
    premier = mois.replace(day=1)
    async with traduire_erreurs_bd():
        ligne = await une(
            cx,
            "insert into objectifs (organisation_id, mois, benefice_vise, ca_vise_par_pays)"
            " values (%s, %s, %s, %s) on conflict (organisation_id, mois) do update"
            " set benefice_vise = excluded.benefice_vise,"
            " ca_vise_par_pays = excluded.ca_vise_par_pays returning id",
            (
                membre.organisation_id,
                premier,
                corps.benefice_vise,
                json.dumps(corps.ca_vise_par_pays),
            ),
        )
    await journaliser(cx, membre, "fixer", "objectif", ligne["id"], None, corps.model_dump())
    return ligne
