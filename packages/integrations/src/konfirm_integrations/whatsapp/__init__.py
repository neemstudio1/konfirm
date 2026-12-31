"""WhatsApp : une seule interface (envoyer, recevoir, statut, sante), une implémentation par mode.

- waha : numéro connecté par QR code, via WAHA hébergé par nous (V1) ;
- cloud : API officielle Meta (V2), derrière la même interface.
"""

from konfirm_integrations.whatsapp.adaptateur import AdaptateurWhatsApp
from konfirm_integrations.whatsapp.evenements import (
    AccuseReception,
    ChangementStatut,
    Evenement,
    Limites,
    MessageRecu,
    Refus,
    lire_evenement,
    verifier_signature,
)

__all__ = [
    "AccuseReception",
    "AdaptateurWhatsApp",
    "ChangementStatut",
    "Evenement",
    "Limites",
    "MessageRecu",
    "Refus",
    "lire_evenement",
    "verifier_signature",
]
