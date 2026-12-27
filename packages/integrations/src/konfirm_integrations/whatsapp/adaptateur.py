"""Interface commune des modes WhatsApp : le reste de Konfirm ne connaît qu'elle."""

from typing import Protocol

from konfirm_integrations.whatsapp.evenements import EtatSession, Evenement


class AdaptateurWhatsApp(Protocol):
    async def envoyer(self, session: str, destinataire: str, texte: str) -> str:
        """Envoie un texte ; renvoie l'id du message chez le fournisseur.

        destinataire : l'adresse reçue du client (@c.us ou @lid), jamais retraduite."""
        ...

    def recevoir(self, corps: bytes, signature: str | None) -> Evenement:
        """Vérifie la signature d'un webhook entrant, puis le lit (Refus si elle est fausse)."""
        ...

    async def statut(self, session: str) -> EtatSession | None:
        """État de la session d'un numéro ; None si elle n'existe pas chez le fournisseur."""
        ...

    async def sante(self) -> bool:
        """Le fournisseur répond-il ?"""
        ...
