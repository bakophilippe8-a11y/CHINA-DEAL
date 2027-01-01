#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script d'analyse visuelle du catalogue chaussures CHINA DEAL.

Deux backends sont disponibles :
- `opencode-free` (PAR DÉFAUT) : utilise exclusivement `opencode/hy4-flash-free`
  via le service OpenCode local, sans clé API personnelle ni dépendance à
  OpenRouter. L'image JPG est transmise en data URL `data:image/jpeg;base64,...`
  avec vérification de ses octets magiques (MIME explicite, sans passer par
  `--file`). Un quota épuisé (429 / `provider.free-limit`) arrête immédiatement
  le traitement, sans nouvel essai ni changement de modèle, et permet une
  reprise exacte au checkpoint.
- `openrouter` (héritage, optionnel) : appelle une API compatible OpenAI avec
  `OPENROUTER_API_KEY` et un contrôle budgétaire conservateur.

Aucune image n'est rendue publique : l'encodage base64 est effectué en mémoire
uniquement.

UTILISATION :
- Simulation (MODE PAR DÉFAUT, aucun appel réseau, aucune dépense, aucune clé) :
      python scripts\analyze_shoes_catalog.py --test --test-limit 5
  Les fichiers générés sont isolés : checkpoint_dry_run.json, *_dry_run.*.
- Analyse réelle avec Hy4.1 Flash Free (après autorisation explicite) :
      python scripts\analyze_shoes_catalog.py --live --max-cost 10
  Aucune clé API requise pour `opencode-free` ; le service OpenCode local doit
  être démarré (`opencode service status`).
- Analyse réelle avec l'backend hérité OpenRouter :
      python scripts\analyze_shoes_catalog.py --live --backend openrouter
  Exige la variable d'environnement OPENROUTER_API_KEY (jamais dans le chat).
- Il n'existe PAS d'option --dry-run : la simulation est implicite dès que
  --live est absent. Ajouter --dry-run provoque une erreur d'arguments.

RESTRICTIONS :
- Sans --live, le script ne fait AUCUN appel réseau, n'utilise AUCUNE clé
  API et n'engage AUCUNE dépense.
- `--live --backend opencode-free` n'exige AUCUNE clé API personnelle et ne
  bascule JAMAIS vers un autre modèle.
- Aucun fichier du site CHINA DEAL n'est modifié.
- Aucune donnée Supabase n'est modifiée.
- Aucune image originale n'est supprimée ni modifiée.
- Aucune clé secrète n'est affichée ni demandée.

DÉPENDANCES : aucune installation requise (bibliothèque standard Python).

RISQUE BUDGÉTAIRE (backend openrouter) : le plafond configuré n'est pas une
garantie absolue. L'API OpenRouter facture à l'issue de chaque appel et
`usage.cost` peut être absent, nul ou différé. Le script contrôle le budget
AVANT chaque appel avec une estimation conservatrice et une marge de sécurité,
puis met à jour le coût cumulé après chaque réponse ; il s'arrête dès que le
plafond effectif est atteint, mais ne peut pas empêcher une facturation
postérieure inconnue. Le backend `opencode-free` a un coût nul et utilise
plutôt la détection de quota comme arrêt de sécurité.

ISOLATION DRY-RUN : le mode simulation utilise un checkpoint et des exports
dédiés (`checkpoint_dry_run.json`, `*_dry_run.*`). Il ne modifie jamais le
checkpoint ni les résultats d'une future analyse réelle.

CONFIRMATION COMMERCIALE : ce script ne confirme JAMAIS une marque ou un
modèle. Les champs `proposed_brand` / `proposed_model` sont des hypothèses,
`toute` valeur de `commercial_confirmation` renvoyée par l'API est ignorée et
forcée à None, et le statut « identifié » est systématiquement rétrogradé.
"""

import argparse
import base64
import csv
import hashlib
import json
import logging
import os
import re
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Dict, List, Optional
from urllib.error import HTTPError, URLError
from urllib import request as urllib_request

sys.path.insert(0, str(Path(__file__).resolve().parent))
import opencode_free_backend as ofb  # noqa: E402

# ---------------------------------------------------------------------------
# Configuration par défaut
# ---------------------------------------------------------------------------

DEFAULT_IMAGES_DIR = (
    r"C:\Users\David BAKO\OneDrive\Documents\Projet par défaut"
    r"\CHINA_DEAL_images_extracted"
)
DEFAULT_OUTPUT_DIR = (
    r"C:\Users\David BAKO\OneDrive\Documents\Projet par défaut"
    r"\reports\shoe-catalog-analysis"
)
DEFAULT_INDEX_FILE = "index.txt"
DEFAULT_CHECKPOINT_FILE = "checkpoint.json"
DEFAULT_DRY_RUN_CHECKPOINT_FILE = "checkpoint_dry_run.json"
DEFAULT_RESULTS_CSV = "identifications.csv"
DEFAULT_RESULTS_JSON = "identifications.json"
DEFAULT_SUMMARY_MD = "rapport_global.md"
DEFAULT_ERRORS_LOG = "errors.log"
# Fichiers dédiés aux simulations : un dry-run ne touche jamais les fichiers réels.
DRY_RUN_RESULTS_CSV = "identifications_dry_run.csv"
DRY_RUN_RESULTS_JSON = "identifications_dry_run.json"
DRY_RUN_SUMMARY_MD = "rapport_global_dry_run.md"
DRY_RUN_ERRORS_LOG = "errors_dry_run.log"

BACKEND_OPENCODE_FREE = "opencode-free"
BACKEND_OPENROUTER = "openrouter"
SUPPORTED_BACKENDS = (BACKEND_OPENCODE_FREE, BACKEND_OPENROUTER)
DEFAULT_BACKEND = BACKEND_OPENCODE_FREE
OPENCODE_FREE_MODEL = ofb.OPENCODE_FREE_MODEL
DEFAULT_OPENCODE_TRANSPORT = ofb.DEFAULT_OPENCODE_TRANSPORT
OPENCODE_TRANSPORTS = ofb.OPENCODE_TRANSPORTS

OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash"
DEFAULT_MODEL = OPENCODE_FREE_MODEL

# Estimations par image (vision) et par réponse texte.
# Ces tarifs sont indicatifs : utiliser --check-tariffs avant un traitement payant.
ESTIMATED_TOKENS_PER_IMAGE = 1500
ESTIMATED_TOKENS_PER_RESPONSE = 500
FALLBACK_INPUT_PRICE_PER_1M = 0.075
FALLBACK_OUTPUT_PRICE_PER_1M = 0.30

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 Mo par image
REQUEST_TIMEOUT_SECONDS = 90

CSV_FIELDS = [
    "shoe_id",
    "image_file",
    "source_pdf",
    "page_number",
    "supplier_reference",
    "bbox_x_min",
    "bbox_y_min",
    "bbox_x_max",
    "bbox_y_max",
    "visual_observation",
    "visual_evidence",
    "brand_clues",
    "proposed_brand",
    "proposed_model",
    "shoe_type",
    "apparent_audience",
    "confidence_level",
    "verification_status",
    "justification",
    "commercial_confirmation",
    "processed_at",
    # Identification commerciale (recherche / filtres) : ajoutes en fin pour
    # preserver l'ordre des colonnes existantes.
    "product_name",
    "product_type",
    "brand",
    "model",
    "gender",
    "identification_confidence",
    "identification_status",
]

PDF_LINE_RE = re.compile(r"^(?P<pdf>.+):\s+\d+\s+pages$", re.IGNORECASE)
IMAGE_LINE_RE = re.compile(
    r"(?P<file>.+?\.jpg)\s*\(from\s+(?P<pdf>.+?),\s*page\s+(?P<page>\d+)\)",
    re.IGNORECASE,
)
BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-]+", re.IGNORECASE)
GENDER_SUFFIX_RE = re.compile(
    r"\s*[\(\-]?\s*(?:pour\s+)?(?:hommes?|femmes?|men|women|"
    r"unisexe|unisex|mixte)\s*[\)\.]?\s*$",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Modèles de données
# ---------------------------------------------------------------------------

class ShoeStatus(Enum):
    IDENTIFIED = "identifié"
    PROBABLE = "probable"
    NOT_IDENTIFIED = "non identifié"


# Le statut IDENTIFIED n'est JAMAIS produit par ce script : la confirmation
# commerciale exige une étape ultérieure indépendante avec source vérifiable.
IDENTIFIED_ALIASES = {
    "identifie", "identifié", "identified", "confirme", "confirmé",
    "confirmed", "verifie", "vérifié", "verified",
}

STATUS_ALIASES = {
    "probable": ShoeStatus.PROBABLE,
    "hypothese": ShoeStatus.PROBABLE,
    "hypothèse": ShoeStatus.PROBABLE,
    "non identifie": ShoeStatus.NOT_IDENTIFIED,
    "non identifié": ShoeStatus.NOT_IDENTIFIED,
    "non_identifie": ShoeStatus.NOT_IDENTIFIED,
    "unidentified": ShoeStatus.NOT_IDENTIFIED,
    "inconnu": ShoeStatus.NOT_IDENTIFIED,
}


@dataclass
class ShoeRecord:
    """Fiche d'une chaussure détectée sur une page de catalogue."""

    shoe_id: str
    image_file: str
    source_pdf: str
    page_number: int
    supplier_reference: Optional[str]
    bbox: List[float]  # [x_min, y_min, x_max, y_max] normalisé 0-1
    visual_observation: str  # observations brutes du modèle
    visual_evidence: List[str]  # indices visuels factuels pour l'identification
    brand_clues: List[str]  # indices visuels de marque
    proposed_brand: Optional[str]  # hypothèse, jamais confirmation commerciale
    proposed_model: Optional[str]
    shoe_type: str
    apparent_audience: Optional[str]
    confidence_level: float  # 0.0 à 1.0 (qualité de la description)
    verification_status: ShoeStatus
    justification: str
    commercial_confirmation: Optional[str] = None  # source commerciale vérifiable
    processed_at: str = ""
    # Identification commerciale : indépendante du genre et de la confirmation
    # commerciale (qui reste interdite à ce stade).
    product_name: str = ""
    product_type: str = "Chaussures"
    brand: Optional[str] = None
    model: Optional[str] = None
    gender: str = "Inconnu"
    identification_confidence: float = 0.0
    identification_status: str = "non identifié"


@dataclass
class PageResult:
    """Résultat d'analyse pour une seule image (une page de catalogue)."""

    image_file: str
    source_pdf: str
    page_number: int
    shoes: List[ShoeRecord]
    api_success: bool
    error_message: Optional[str] = None
    tokens_used: Optional[int] = None
    cost_estimate_usd: Optional[float] = None
    quota_exhausted: bool = False
    retry_after_ms: Optional[int] = None


@dataclass
class AnalysisConfig:
    images_dir: str
    output_dir: str
    index_file: str
    model: str
    max_cost_usd: float
    batch_size: int
    test_mode: bool
    test_limit: int
    dry_run: bool
    backend: str = DEFAULT_BACKEND
    opencode_transport: str = DEFAULT_OPENCODE_TRANSPORT
    max_retries: int = 3
    retry_delay: float = 2.0
    delay_between_calls: float = 0.5
    retry_failed: bool = False
    check_tariffs: bool = False
    safety_margin: float = 0.20  # marge de sécurité (fraction du plafond réservée)
    estimated_cost_usd: float = 0.0
    total_images: int = 0
    start_time: str = ""


# ---------------------------------------------------------------------------
# Utilitaires
# ---------------------------------------------------------------------------

def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sanitize_error(message: str, max_len: int = 500) -> str:
    """Évite qu'un texte d'erreur ne contienne un jeton Bearer ou devienne énorme."""
    cleaned = BEARER_RE.sub(r"\1[REDACTED]", str(message))
    return cleaned[:max_len]


def generate_shoe_id(image_file: str, page_number: int, shoe_index: int) -> str:
    """Génère un identifiant unique et déterministe pour une chaussure."""
    base = f"{image_file}_p{page_number}_s{shoe_index}"
    return "shoe_" + hashlib.sha1(base.encode("utf-8")).hexdigest()[:12]


def image_key(image_file: str, page_number: int) -> str:
    return f"{image_file}_p{page_number}"


def page_result_to_dict(result: PageResult) -> dict:
    """Sérialise un PageResult en JSON-safe (Enum -> chaîne)."""
    return {
        "image_file": result.image_file,
        "source_pdf": result.source_pdf,
        "page_number": result.page_number,
        "api_success": result.api_success,
        "error_message": result.error_message,
        "tokens_used": result.tokens_used,
        "cost_estimate_usd": result.cost_estimate_usd,
        "shoes": [
            {
                "shoe_id": s.shoe_id,
                "image_file": s.image_file,
                "source_pdf": s.source_pdf,
                "page_number": s.page_number,
                "supplier_reference": s.supplier_reference,
                "bbox": s.bbox,
                "visual_observation": s.visual_observation,
                "visual_evidence": s.visual_evidence,
                "brand_clues": s.brand_clues,
                "proposed_brand": s.proposed_brand,
                "proposed_model": s.proposed_model,
                "shoe_type": s.shoe_type,
                "apparent_audience": s.apparent_audience,
                "confidence_level": s.confidence_level,
                "verification_status": s.verification_status.value,
                "justification": s.justification,
                "commercial_confirmation": None,
                "processed_at": s.processed_at,
                "product_name": s.product_name,
                "product_type": s.product_type,
                "brand": s.brand,
                "model": s.model,
                "gender": s.gender,
                "identification_confidence": s.identification_confidence,
                "identification_status": s.identification_status,
            }
            for s in result.shoes
        ],
    }


def normalize_bbox(raw: object, image_width: Optional[int] = None,
                   image_height: Optional[int] = None) -> List[float]:
    """
    Valide et normalise une bbox [x_min, y_min, x_max, y_max] entre 0 et 1.
    Accepte les valeurs 0-1, 0-100 (pourcent) ou pixels si dimensions fournies.
    En cas de valeur invalide, retourne la page entière [0, 0, 1, 1].
    """
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        return [0.0, 0.0, 1.0, 1.0]
    try:
        vals = [float(v) for v in raw]
    except (TypeError, ValueError):
        return [0.0, 0.0, 1.0, 1.0]

    if image_width and image_height and max(vals) > 2.0 and min(vals) >= 0.0:
        divisor_x = float(image_width)
        divisor_y = float(image_height)
        vals = [vals[0] / divisor_x, vals[1] / divisor_y,
                vals[2] / divisor_x, vals[3] / divisor_y]
    elif max(vals) > 1.0 and max(vals) <= 100.0 and min(vals) >= 0.0:
        vals = [v / 100.0 for v in vals]

    vals = [min(1.0, max(0.0, v)) for v in vals]
    if vals[2] <= vals[0] or vals[3] <= vals[1]:
        return [0.0, 0.0, 1.0, 1.0]
    return [round(v, 4) for v in vals]


def normalize_status(raw: object) -> ShoeStatus:
    """
    Traduit le statut renvoyé par le modèle.
    RÈGLE ABSOLUE : ce script ne produit JAMAIS ShoeStatus.IDENTIFIED.
    Toute demande de statut « identifié / confirmé » est rétrogradée en
    « probable » (ou « non identifié » si aucun indice de marque n'est présent).
    La confirmation commerciale relève exclusivement d'une étape ultérieure
    indépendante avec source vérifiable.
    """
    text = str(raw or "").strip().lower().replace("-", " ").replace("_", " ")
    if text in IDENTIFIED_ALIASES:
        return ShoeStatus.PROBABLE
    return STATUS_ALIASES.get(text, ShoeStatus.NOT_IDENTIFIED)


def normalize_clues(raw: object) -> List[str]:
    if isinstance(raw, list):
        return [str(x).strip() for x in raw
                if x is not None and str(x).strip()]
    if isinstance(raw, str) and raw.strip():
        return [raw.strip()]
    return []


# ---------------------------------------------------------------------------
# Identification commerciale (recherche / filtres)
# ---------------------------------------------------------------------------

GENERIC_NULL_TOKENS = {
    "", "null", "none", "n/a", "na", "inconnu", "inconnue",
    "aucun", "aucune", "sans", "-", "?",
}

PRODUCT_TYPE_ALIASES = {
    "sneaker": "Sneakers", "sneakers": "Sneakers",
    "basket": "Sneakers", "baskets": "Sneakers",
    "chaussure de sport": "Sneakers", "chaussures de sport": "Sneakers",
    "sport": "Sneakers", "running": "Sneakers",
    "sandale": "Sandales", "sandales": "Sandales",
    "claquette": "Sandales", "claquettes": "Sandales",
    "mocassin": "Mocassins", "mocassins": "Mocassins",
    "loafer": "Mocassins", "loafers": "Mocassins",
    "botte": "Bottes", "bottes": "Bottes",
    "boot": "Bottes", "boots": "Bottes",
    "talon": "Talons", "talons": "Talons",
    "escarpin": "Talons", "escarpins": "Talons",
    "heel": "Talons", "heels": "Talons",
    "chaussure de ville": "Chaussures de ville",
    "chaussures de ville": "Chaussures de ville",
    "derby": "Chaussures de ville", "oxford": "Chaussures de ville",
}

GENDER_ALIASES = {
    "homme": "Homme", "hommes": "Homme", "men": "Homme", "man": "Homme",
    "masculin": "Homme",
    "femme": "Femme", "femmes": "Femme", "women": "Femme", "woman": "Femme",
    "feminin": "Femme", "féminin": "Femme",
    "mixte": "Mixte", "unisexe": "Mixte", "unisex": "Mixte",
    "inconnu": "Inconnu", "inconnue": "Inconnu", "unknown": "Inconnu",
}

IDENTIFICATION_STATUS_ALIASES = {
    "identifie": "identifié", "identifié": "identifié", "identified": "identifié",
    "identification partielle": "identification partielle",
    "partiel": "identification partielle", "partielle": "identification partielle",
    "partial": "identification partielle",
    "non identifie": "non identifié", "non identifié": "non identifié",
    "non_identifie": "non identifié", "unidentified": "non identifié",
}

IDENTIFICATION_STATUS_RANK = {
    "non identifié": 0,
    "identification partielle": 1,
    "identifié": 2,
}


def strip_gender_suffix(value: str) -> str:
    """Retire tout suffixe de genre ajoute au nom commercial."""
    return GENDER_SUFFIX_RE.sub("", str(value or "").strip()).strip(" -(),")


def normalize_brand(raw: object) -> Optional[str]:
    """Marque explicitement identifiable, sinon None (jamais invente)."""
    text = strip_gender_suffix(raw)
    return None if text.lower() in GENERIC_NULL_TOKENS else text


def normalize_model(raw: object) -> Optional[str]:
    """Modele explicitement identifiable, sinon None (jamais invente)."""
    text = strip_gender_suffix(raw)
    return None if text.lower() in GENERIC_NULL_TOKENS else text


def normalize_product_type(raw: object) -> str:
    """Type canonique utilise pour le nom generique et les filtres."""
    text = str(raw or "").strip()
    key = text.lower().replace("-", " ")
    if key in PRODUCT_TYPE_ALIASES:
        return PRODUCT_TYPE_ALIASES[key]
    return text if text.lower() not in GENERIC_NULL_TOKENS else "Chaussures"


def normalize_gender(raw: object) -> str:
    """
    Genre strictement derive d'un indicateur explicite.
    Aucune deduction a partir de la forme, de la couleur ou du style : sinon Inconnu.
    """
    key = str(raw or "").strip().lower().replace("-", " ")
    return GENDER_ALIASES.get(key, "Inconnu")


def build_product_name(brand: Optional[str], model: Optional[str],
                       product_type: str) -> str:
    """
    Nom commercial = marque + modele si identifiables, sinon nom generique du type.
    Independant du genre : aucun suffixe 'pour homme' / 'pour femme' n'est ajoute.
    """
    model_clean = normalize_model(model) or ""
    brand_clean = normalize_brand(brand) or ""
    if model_clean:
        if brand_clean and not model_clean.lower().startswith(brand_clean.lower()):
            return strip_gender_suffix(f"{brand_clean} {model_clean}")
        return model_clean
    return normalize_product_type(product_type)


def normalize_identification_status(raw: object, brand: Optional[str],
                                   model: Optional[str]) -> str:
    """
    Statut d'identification visuelle, sans jamais sur-affirmer par rapport
    aux preuves visuelles (brand + model) ni confondre avec la confirmation
    commerciale, qui reste interdite a ce stade.
    """
    if brand and model:
        derived = "identifié"
    elif brand or model:
        derived = "identification partielle"
    else:
        derived = "non identifié"
    key = str(raw or "").strip().lower().replace("_", " ")
    declared = IDENTIFICATION_STATUS_ALIASES.get(key)
    if declared and IDENTIFICATION_STATUS_RANK[declared] <= IDENTIFICATION_STATUS_RANK[derived]:
        return declared
    return derived


def _iter_balanced_json_candidates(raw: str):
    """Extrait les sous-chaînes JSON équilibrées (objets ou tableaux)."""
    for open_ch, close_ch in (("{", "}"), ("[", "]")):
        start = raw.find(open_ch)
        while start != -1:
            depth = 0
            in_string = False
            escaped = False
            for pos in range(start, len(raw)):
                char = raw[pos]
                if in_string:
                    if escaped:
                        escaped = False
                    elif char == "\\":
                        escaped = True
                    elif char == '"':
                        in_string = False
                    continue
                if char == '"':
                    in_string = True
                elif char == open_ch:
                    depth += 1
                elif char == close_ch:
                    depth -= 1
                    if depth == 0:
                        yield raw[start:pos + 1]
                        break
            start = raw.find(open_ch, start + 1)


def parse_model_json(raw_text: object):
    """
    Parse strictement un JSON retourne par le modele :
    JSON direct, bloc Markdown ```json ... ```, ou JSON entoure de texte.
    Aucun champ n'est ajoute ni complete : la validation metier reste stricte.
    """
    text = str(raw_text or "")
    stripped = text.strip()
    if not stripped:
        raise ValueError("Reponse vide : aucun JSON")
    candidates = [stripped]
    for match in re.finditer(r"```(?:json)?\s*([\s\S]*?)```", text,
                             re.IGNORECASE):
        block = match.group(1).strip()
        if block:
            candidates.append(block)
    candidates.extend(_iter_balanced_json_candidates(text))
    seen = set()
    for candidate in candidates:
        if candidate in seen:
            continue
        seen.add(candidate)
        try:
            return json.loads(candidate)
        except ValueError:
            continue
    raise ValueError("Aucun JSON valide trouve dans la reponse")


def load_checkpoint(output_dir: str, filename: str = DEFAULT_CHECKPOINT_FILE) -> dict:
    """Charge le checkpoint demandé ou en crée un nouveau."""
    cp_path = Path(output_dir) / filename
    if cp_path.exists():
        with open(cp_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        for key in ("processed_images", "failed_images", "results",
                    "total_cost_usd"):
            data.setdefault(key, [] if key != "total_cost_usd" else 0.0)
        if isinstance(data["results"], list):
            # Migration: liste -> dict indexé par clé d'image
            migrated = {}
            for item in data["results"]:
                if isinstance(item, dict) and "image_file" in item:
                    k = image_key(item["image_file"], item.get("page_number", 0))
                    migrated[k] = item
            data["results"] = migrated
        return data
    return {
        "processed_images": [],
        "failed_images": [],
        "results": {},
        "total_cost_usd": 0.0,
        "last_updated": "",
    }


def save_checkpoint(output_dir: str, checkpoint: dict,
                    filename: str = DEFAULT_CHECKPOINT_FILE) -> None:
    """Sauvegarde atomique du checkpoint pour éviter toute corruption."""
    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)
    cp_path = output_path / filename
    tmp_path = output_path / (filename + ".tmp")
    checkpoint["last_updated"] = utc_now()
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(checkpoint, f, ensure_ascii=False, indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp_path, cp_path)


def read_index(images_dir: str) -> List[dict]:
    """
    Lit index.txt et retourne la liste des images avec PDF d'origine
    et numéro de page.
    """
    index_path = Path(images_dir) / DEFAULT_INDEX_FILE
    entries: List[dict] = []
    if not index_path.exists():
        return entries

    current_pdf: Optional[str] = None
    with open(index_path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line:
                continue
            pdf_match = PDF_LINE_RE.match(line)
            if pdf_match:
                current_pdf = pdf_match.group("pdf").strip()
                continue
            img_match = IMAGE_LINE_RE.search(line)
            if img_match:
                pdf_from_line = img_match.group("pdf").strip()
                try:
                    page_num = int(img_match.group("page"))
                except ValueError:
                    page_num = 0
                entries.append(
                    {
                        "image_file": img_match.group("file").strip(),
                        "source_pdf": pdf_from_line or current_pdf or "inconnu",
                        "page_number": page_num,
                    }
                )
    return entries


def encode_image_base64(image_path: Path) -> str:
    """Encode un fichier JPG en base64 (en mémoire uniquement)."""
    if image_path.stat().st_size > MAX_IMAGE_BYTES:
        raise ValueError(f"Image trop volumineuse (> {MAX_IMAGE_BYTES} octets)")
    with open(image_path, "rb") as f:
        return base64.b64encode(f.read()).decode("utf-8")


def build_api_messages(image_base64: str, prompt: str) -> list:
    """Construit les messages pour l'API OpenRouter compatible OpenAI."""
    return [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {
                    "type": "image_url",
                    "image_url": {
                        "url": f"data:image/jpeg;base64,{image_base64}"
                    },
                },
            ],
        }
    ]


def get_pricing(model: str, input_price: float, output_price: float) -> tuple:
    """
    Tente de récupérer les tarifs réels depuis l'endpoint PUBLIC
    https://openrouter.ai/api/v1/models (aucune clé requise).
    En cas d'échec, retourne les tarifs de repli et un avertissement.
    """
    try:
        req = urllib_request.Request(
            OPENROUTER_MODELS_URL, headers={"Accept": "application/json"}
        )
        with urllib_request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for item in data.get("data", []):
            if item.get("id") == model:
                pricing = item.get("pricing", {})
                p_in = float(pricing.get("prompt", input_price))
                p_out = float(pricing.get("completion", output_price))
                return p_in, p_out, "tarifs OpenRouter verifies"
    except Exception:
        pass
    return input_price, output_price, "tarifs indicatifs (verification impossible)"


def estimate_cost_usd(num_images: int, model: str = DEFAULT_MODEL,
                      input_price_per_1m: float = FALLBACK_INPUT_PRICE_PER_1M,
                      output_price_per_1m: float = FALLBACK_OUTPUT_PRICE_PER_1M) -> float:
    """Estime le coût en USD à partir des tarifs fournis."""
    input_tokens = num_images * ESTIMATED_TOKENS_PER_IMAGE
    output_tokens = num_images * ESTIMATED_TOKENS_PER_RESPONSE
    cost = (input_tokens / 1_000_000) * input_price_per_1m + (
        output_tokens / 1_000_000
    ) * output_price_per_1m
    return round(cost, 6)


def effective_budget_cap(max_cost_usd: float, safety_margin: float) -> float:
    """Plafond opérationnel après réservation de la marge de sécurité."""
    margin = min(0.95, max(0.0, float(safety_margin)))
    return round(float(max_cost_usd) * (1.0 - margin), 6)


def conservative_call_cost(model: str, input_price: float,
                           output_price: float,
                           api_cost: Optional[float],
                           free_tier: bool = False) -> tuple:
    """
    Retourne (cout_retenu, cout_reel_connu).
    Pour le backend gratuit `opencode-free`, le coût est nul par définition.
    Sinon, si l'API ne fournit pas de coût réel exploitable (None ou 0), on
    retient l'estimation conservatrice afin de ne pas sous-estimer le cumul.
    """
    if free_tier:
        return 0.0, True
    if api_cost is not None:
        try:
            value = float(api_cost)
            if value > 0:
                return value, True
        except (TypeError, ValueError):
            pass
    return estimate_cost_usd(1, model, input_price, output_price), False


def call_openrouter_api(
    api_key: str, model: str, messages: list, max_tokens: int = 4000,
    max_retries: int = 3, retry_delay: float = 2.0,
) -> dict:
    """
    Appelle l'API OpenRouter avec retries et backoff exponentiel.
    Un jeton Bearer n'est jamais journalisé ni renvoyé dans les erreurs.
    """
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/bakophilippe8-a11y/CHINA-DEAL",
        "X-Title": "CHINA DEAL Shoe Catalog Analysis",
    }
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
    }
    data = json.dumps(payload).encode("utf-8")

    last_error = ""
    for attempt in range(max_retries + 1):
        req = urllib_request.Request(
            OPENROUTER_API_URL, data=data, headers=headers, method="POST"
        )
        try:
            with urllib_request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
                result = json.loads(resp.read().decode("utf-8"))
                usage = result.get("usage", {})
                raw_cost = usage.get("cost")
                try:
                    cost_usd = float(raw_cost) if raw_cost is not None else None
                except (TypeError, ValueError):
                    cost_usd = None
                return {
                    "success": True,
                    "data": result,
                    "tokens_used": usage.get("total_tokens", 0),
                    "cost_usd": cost_usd,
                    "error": None,
                }
        except HTTPError as e:
            last_error = sanitize_error(
                f"HTTP {e.code}: {e.read().decode('utf-8', errors='ignore')}"
            )
            retryable = e.code in (408, 429, 500, 502, 503, 504)
            if not retryable or attempt >= max_retries:
                break
            retry_after = e.headers.get("Retry-After")
            wait = float(retry_after) if retry_after and retry_after.isdigit() else (
                retry_delay * (2 ** attempt)
            )
            time.sleep(min(wait, 60.0))
        except (URLError, TimeoutError) as e:
            last_error = sanitize_error(str(e))
            if attempt >= max_retries:
                break
            time.sleep(min(retry_delay * (2 ** attempt), 60.0))
        except Exception as e:
            last_error = sanitize_error(str(e))
            break

    return {
        "success": False,
        "data": None,
        "tokens_used": 0,
        "cost_usd": 0.0,
        "error": last_error,
    }


def call_backend(backend: str, model: str, prompt: str, image_path: Path,
                 api_key: Optional[str] = None,
                 max_retries: int = 3, retry_delay: float = 2.0,
                 opencode_transport: str = DEFAULT_OPENCODE_TRANSPORT,
                 timeout: int = REQUEST_TIMEOUT_SECONDS,
                 log_dir: Optional[str] = None) -> dict:
    """
    Dispatch vers le backend choisi, avec le même contrat de résultat.

    `opencode-free` ne fait aucun retry, n'utilise aucune clé et ne bascule
    jamais vers un autre modèle : un quota épuisé remonte `quota_exhausted`.
    """
    if backend == BACKEND_OPENCODE_FREE:
        try:
            return ofb.call_opencode_free(
                model, prompt, image_path,
                transport=opencode_transport, timeout=timeout,
                log_dir=log_dir,
            )
        except ofb.OpenCodeQuotaError as exc:
            return ofb.quota_result(exc)
        except ofb.OpenCodeBackendError as exc:
            return {
                "success": False,
                "data": None,
                "tokens_used": 0,
                "cost_usd": 0.0,
                "error": ofb.sanitize_text(str(exc)),
                "quota_exhausted": False,
                "retry_after_ms": None,
            }
    if backend == BACKEND_OPENROUTER:
        image_b64 = encode_image_base64(image_path)
        messages = build_api_messages(image_b64, prompt)
        return call_openrouter_api(
            api_key, model, messages,
            max_retries=max_retries, retry_delay=retry_delay,
        )
    raise ValueError(f"Backend inconnu: {sanitize_error(backend)}")


# ---------------------------------------------------------------------------
# Prompt du modèle de vision
# ---------------------------------------------------------------------------

VISION_PROMPT = """Tu es un expert en identification commerciale de chaussures pour le catalogue CHINA DEAL (importation Chine -> Burkina Faso).

Tache : analyse l'image fournie (une page de catalogue fournisseur) et identifie TOUTES les chaussures presentes. PRIORITE : le veritable nom commercial du modele lorsqu'il est reconnaissable, pas une simple description physique.

Exemples attendus :
- Jordan 4 recognissable -> "Jordan 4" (pas "basket montante")
- Nike Air Force 1 recognissable -> "Nike Air Force 1"
- Adidas Samba recognissable -> "Adidas Samba"
- Modele inconnu -> nom generique du type : "Sneakers", "Sandales", "Mocassins", "Bottes", "Talons"...

Retourne UNIQUEMENT un objet JSON valide de la forme :
{"shoes": [ ... une entree par chaussure detectee ... ]}

Pour CHAQUE chaussure, l'entree contient :
- "product_name": nom commercial exact si identifiable (marque + modele), sinon uniquement le nom generique du type. Independant du genre : n'ajoute JAMAIS "pour homme" ni "pour femme".
- "product_type": type canonique parmi "Sneakers", "Sandales", "Mocassins", "Bottes", "Talons", "Chaussures de ville" (ou type equivalent).
- "supplier_reference": reference fournisseur exactement lisible sur la page, sinon null. Ne jamais reprendre la reference d'une autre ligne.
- "visual_evidence": liste courte d'indices visuels observables qui appuient l'identification. Ne pas inclure de supposition ni de caracteristique invisible.
- "brand": marque identifiable (ex. "Jordan", "Nike", "Adidas"), sinon null.
- "model": modele identifiable (ex. "Jordan 4", "Air Force 1", "Samba"), sinon null.
- "gender": UNIQUEMENT si un indicateur explicite est visible (texte, etiquette, titre de section, rayon) : "Homme", "Femme" ou "Mixte" ; sinon "Inconnu". Ne devine JAMAIS le genre d'apres la forme, la couleur ou le style.
- "identification_confidence": score de 0.0 a 1.0 de la reconnaissance commerciale.
- "identification_status": "identifié" si marque ET modele sont clairement recognissables, "identification partielle" si l'un des deux seulement, sinon "non identifié".
- "shoe_index": numero de la chaussure sur la page (1, 2, 3...)
- "bbox": [x_min, y_min, x_max, y_max] en coordonnees normalisees entre 0 et 1
- "visual_observation": description detaillee et objective de ce que tu vois (forme, couleur, materiau, semelle, talon, lacets, etc.)
- "brand_clues": liste des indices visuels (logo, texte, nom grave, etiquette). Peut etre vide.
- "proposed_brand": identique a "brand" (marque identifiable, sinon null)
- "proposed_model": identique a "model" (modele identifiable, sinon null)
- "shoe_type": identique a "product_type"
- "apparent_audience": identique a "gender" si determine, sinon null
- "confidence_level": identique a "identification_confidence"
- "verification_status": "probable" si un indice visuel de marque est present mais non verifie par source commerciale, sinon "non identifie". Ne jamais mettre "identifie" ni "confirme" : la confirmation commerciale est interdite a ce stade et sera faite plus tard par une etape independante. Ce champ est distinct de "identification_status".
- "justification": explication concise de l'identification et du statut
- "commercial_confirmation": toujours null. Le code force cette valeur a null : toute confirmation inventee est ignoree.

REGLES STRICTES :
1. Ne remplace JAMAIS un modele commercial recognizable par une description generique.
2. N'invente JAMAIS une marque, un modele ou une reference commerciale : sans indice visuel clair, "brand" et "model" sont null et "product_name" est le nom generique du type.
3. Le nom commercial est independant du genre : ne jamais ajouter "pour homme" ou "pour femme" dans "product_name", "brand" ou "model". Le genre est un attribut separe.
4. Ne devine PAS le genre par supposition visuelle : "Inconnu" si aucun indicateur explicite.
5. Separe strictement observations visuelles (visual_observation), indices generaux (visual_evidence), indices de marque (brand_clues), identification commerciale (product_name, brand, model, identification_status) et confirmation commerciale (toujours null ici).
6. Une page peut contenir zero, une ou plusieurs chaussures. Cree une entree distincte pour chacune.

Aucun texte autour du JSON, aucun bloc markdown.
"""


# ---------------------------------------------------------------------------
# Analyseur principal
# ---------------------------------------------------------------------------

class CatalogAnalyzer:
    def __init__(self, config: AnalysisConfig):
        if config.backend not in SUPPORTED_BACKENDS:
            raise ValueError(f"Backend non pris en charge: {sanitize_error(config.backend)}")
        if config.backend == BACKEND_OPENCODE_FREE:
            if config.opencode_transport not in OPENCODE_TRANSPORTS:
                raise ValueError(
                    f"Transport OpenCode inconnu: {sanitize_error(config.opencode_transport)}"
                )
            config.model = ofb.validate_opencode_model(config.model)
        self.config = config
        self.free_tier = config.backend == BACKEND_OPENCODE_FREE
        self.stopped_by_quota = False
        self.quota_blocked_image: Optional[str] = None
        self.quota_retry_after_ms: Optional[int] = None
        self.checkpoint_file = (
            DEFAULT_DRY_RUN_CHECKPOINT_FILE if config.dry_run
            else DEFAULT_CHECKPOINT_FILE
        )
        self.logger = self._setup_logger()
        self.checkpoint = load_checkpoint(config.output_dir, self.checkpoint_file)
        self.results: List[PageResult] = []
        self.total_cost_usd = float(self.checkpoint.get("total_cost_usd", 0.0))
        self.input_price = FALLBACK_INPUT_PRICE_PER_1M
        self.output_price = FALLBACK_OUTPUT_PRICE_PER_1M
        self.effective_cap = effective_budget_cap(
            config.max_cost_usd, config.safety_margin
        )
        # Tarifs réels utilisés uniquement pour le backend payant OpenRouter.
        if config.check_tariffs and not self.free_tier:
            self.input_price, self.output_price, note = get_pricing(
                config.model, self.input_price, self.output_price
            )
            self.logger.info("Tarifs: %s", note)
            print(f"Tarifs: {note}")
        self.logger.info(
            "Backend %s, modele %s ; plafond configure %.6f USD, "
            "marge %.0f%%, plafond operationnel %.6f USD",
            config.backend, config.model, config.max_cost_usd,
            config.safety_margin * 100, self.effective_cap
        )

    def _setup_logger(self) -> logging.Logger:
        logger = logging.getLogger("china_deal_shoes")
        logger.setLevel(logging.INFO)
        log_path = Path(self.config.output_dir) / (
            DRY_RUN_ERRORS_LOG if self.config.dry_run else DEFAULT_ERRORS_LOG
        )
        log_path.parent.mkdir(parents=True, exist_ok=True)
        if not any(isinstance(h, logging.FileHandler) and
                   h.baseFilename == str(log_path.resolve())
                   for h in logger.handlers):
            fh = logging.FileHandler(log_path, encoding="utf-8")
            fh.setFormatter(
                logging.Formatter("%(asctime)s - %(levelname)s - %(message)s")
            )
            logger.addHandler(fh)
        return logger

    def close(self) -> None:
        """Ferme proprement les gestionnaires de log (utile sur Windows)."""
        for h in list(self.logger.handlers):
            h.flush()
            h.close()
            self.logger.removeHandler(h)

    def get_images_to_process(self) -> List[dict]:
        """Retourne la liste des images à traiter, sans doublons avec le checkpoint."""
        all_entries = read_index(self.config.images_dir)
        if self.config.test_mode:
            all_entries = all_entries[: self.config.test_limit]

        done = set(self.checkpoint.get("processed_images", []))
        failed = set()
        if not self.config.retry_failed:
            failed = set(self.checkpoint.get("failed_images", []))

        to_process: List[dict] = []
        seen = set()
        for entry in all_entries:
            key = image_key(entry["image_file"], entry["page_number"])
            if key in seen or key in done or key in failed:
                continue
            seen.add(key)
            to_process.append(entry)
        return to_process

    def check_budget(self, num_images: int) -> tuple:
        """
        Estimation préalable avec marge de sécurité.
        Le plafond n'est PAS une garantie absolue : l'API peut facturer des
        appels dont le coût réel n'est connu qu'après la réponse (ou différé).
        """
        estimated = estimate_cost_usd(
            num_images, self.config.model, self.input_price, self.output_price
        )
        total = self.total_cost_usd + estimated
        if total > self.effective_cap:
            return (
                False,
                estimated,
                (
                    "DEPASSEMENT DU PLAFOND OPERATIONNEL : cout estime "
                    f"{total:.6f} USD > plafond effectif {self.effective_cap:.6f} USD "
                    f"(plafond configure {self.config.max_cost_usd:.6f} USD, "
                    f"marge {self.config.safety_margin * 100:.0f}%)."
                ),
            )
        return (
            True,
            estimated,
            (
                f"Cout estime : {total:.6f} USD "
                f"(plafond effectif : {self.effective_cap:.6f} USD ; "
                f"configure : {self.config.max_cost_usd:.6f} USD ; "
                f"marge : {self.config.safety_margin * 100:.0f}%). "
                "ATTENTION : le plafond n'est pas une garantie absolue avant "
                "facturation si le cout reel de l'API est inconnu."
            ),
        )

    def process_image(self, entry: dict, api_key: Optional[str]) -> PageResult:
        """Traite une seule image sans modifier l'original."""
        image_file = entry["image_file"]
        pdf_name = entry["source_pdf"]
        page_num = entry["page_number"]
        image_path = Path(self.config.images_dir) / image_file

        if not image_path.exists():
            return PageResult(image_file, pdf_name, page_num, [], False,
                              f"Fichier introuvable: {image_path}")

        try:
            image_b64 = encode_image_base64(image_path)
        except Exception as e:
            return PageResult(image_file, pdf_name, page_num, [], False,
                              sanitize_error(str(e)))

        if self.config.dry_run:
            self.logger.info("[DRY RUN] Traitement simule: %s", image_file)
            time.sleep(0.02)
            fake = ShoeRecord(
                shoe_id=generate_shoe_id(image_file, page_num, 1),
                image_file=image_file,
                source_pdf=pdf_name,
                page_number=page_num,
                bbox=[0.1, 0.2, 0.4, 0.6],
                visual_observation=(
                    "Description simulee (aucun appel API) : chaussure "
                    "de sport blanche, semelle epaisse, logo non lisible."
                ),
                supplier_reference=None,
                visual_evidence=[],
                brand_clues=[],
                proposed_brand=None,
                proposed_model=None,
                shoe_type="Sneakers",
                apparent_audience=None,
                confidence_level=0.0,
                verification_status=ShoeStatus.NOT_IDENTIFIED,
                justification="Mode simulation : aucune analyse reellement effectuee.",
                commercial_confirmation=None,
                processed_at=utc_now(),
                product_name="Sneakers",
                product_type="Sneakers",
                brand=None,
                model=None,
                gender="Inconnu",
                identification_confidence=0.0,
                identification_status="non identifié",
            )
            return PageResult(
                image_file, pdf_name, page_num, [fake], True,
                tokens_used=ESTIMATED_TOKENS_PER_IMAGE + ESTIMATED_TOKENS_PER_RESPONSE,
                cost_estimate_usd=0.0,
            )

        api_result = call_backend(
            self.config.backend, self.config.model, VISION_PROMPT, image_path,
            api_key=api_key,
            max_retries=self.config.max_retries,
            retry_delay=self.config.retry_delay,
            opencode_transport=self.config.opencode_transport,
            log_dir=self.config.output_dir,
        )
        if not api_result["success"]:
            if api_result.get("quota_exhausted"):
                self.logger.warning(
                    "QUOTA GRATUIT EPUISE pour %s : arret immediat, "
                    "aucun nouvel essai ni changement de modele.",
                    image_file,
                )
                return PageResult(
                    image_file, pdf_name, page_num, [], False,
                    api_result["error"], quota_exhausted=True,
                    retry_after_ms=api_result.get("retry_after_ms"),
                )
            self.logger.error("Erreur API pour %s: %s", image_file, api_result["error"])
            return PageResult(image_file, pdf_name, page_num, [], False,
                              api_result["error"])

        # L'appel API a réussi : son coût est facturable même si le parsing
        # de la réponse échoue ensuite. Le backend gratuit a un coût nul.
        cost_retained, cost_known = conservative_call_cost(
            self.config.model, self.input_price, self.output_price,
            api_result.get("cost_usd"), free_tier=self.free_tier,
        )
        tokens_used = api_result.get("tokens_used", 0)
        if not cost_known:
            self.logger.warning(
                "Cout reel non fourni pour %s : estimation conservatrice retenue.",
                image_file,
            )

        try:
            content = api_result["data"]["choices"][0]["message"]["content"]
            parsed = parse_model_json(content)
            if isinstance(parsed, list):
                shoes_data = parsed
            elif isinstance(parsed, dict):
                shoes_data = parsed.get("shoes")
                if shoes_data is None:
                    for alt in ("results", "chaussures", "items"):
                        if isinstance(parsed.get(alt), list):
                            shoes_data = parsed[alt]
                            break
            else:
                shoes_data = None
            if not isinstance(shoes_data, list):
                raise ValueError("Format JSON inattendu : liste 'shoes' absente")

            shoes: List[ShoeRecord] = []
            for i, s in enumerate(shoes_data):
                if not isinstance(s, dict):
                    continue
                # SÉCURITÉ : toute valeur de commercial_confirmation renvoyée
                # par le modèle est ignorée et forcée à None.
                brand = normalize_brand(
                    s.get("brand") if s.get("brand") is not None
                    else s.get("proposed_brand")
                )
                model = normalize_model(
                    s.get("model") if s.get("model") is not None
                    else s.get("proposed_model")
                )
                product_type = normalize_product_type(
                    s.get("product_type") if s.get("product_type") is not None
                    else s.get("shoe_type")
                )
                gender = normalize_gender(
                    s.get("gender") if s.get("gender") is not None
                    else s.get("apparent_audience")
                )
                raw_confidence = (
                    s.get("identification_confidence")
                    if s.get("identification_confidence") is not None
                    else s.get("confidence_level", 0.0)
                )
                try:
                    confidence = max(0.0, min(1.0, float(raw_confidence)))
                except (TypeError, ValueError):
                    confidence = 0.0
                product_name = build_product_name(brand, model, product_type)
                identification_status = normalize_identification_status(
                    s.get("identification_status"), brand, model
                )
                shoes.append(
                    ShoeRecord(
                        shoe_id=generate_shoe_id(image_file, page_num, i + 1),
                        image_file=image_file,
                        source_pdf=pdf_name,
                        page_number=page_num,
                        supplier_reference=(
                            str(s.get("supplier_reference")).strip()[:120]
                            if s.get("supplier_reference") is not None
                            and str(s.get("supplier_reference")).strip()
                            else None
                        ),
                        bbox=normalize_bbox(s.get("bbox")),
                        visual_observation=str(s.get("visual_observation", "")),
                        visual_evidence=normalize_clues(s.get("visual_evidence")),
                        brand_clues=normalize_clues(s.get("brand_clues")),
                        proposed_brand=brand,
                        proposed_model=model,
                        shoe_type=product_type,
                        apparent_audience=gender if gender != "Inconnu" else None,
                        confidence_level=confidence,
                        verification_status=normalize_status(
                            s.get("verification_status")
                        ),
                        justification=str(s.get("justification", "")),
                        commercial_confirmation=None,
                        processed_at=utc_now(),
                        product_name=product_name,
                        product_type=product_type,
                        brand=brand,
                        model=model,
                        gender=gender,
                        identification_confidence=confidence,
                        identification_status=identification_status,
                    )
                )
            return PageResult(
                image_file, pdf_name, page_num, shoes, True,
                tokens_used=tokens_used,
                cost_estimate_usd=cost_retained,
            )
        except Exception as e:
            detail = sanitize_error(str(e))
            diag = api_result.get("generation_meta") or {}
            excerpt = api_result.get("raw_text_excerpt")
            if excerpt:
                detail += f" | extrait brut: {excerpt[:300]}"
            if diag:
                detail += (
                    f" | statut HTTP: {diag.get('generate_http_status')}"
                    f" | longueur texte: {diag.get('text_len')}"
                )
            self.logger.error("Erreur parsing pour %s: %s", image_file,
                              sanitize_error(detail))
            return PageResult(
                image_file, pdf_name, page_num, [], False,
                f"Erreur parsing reponse: {sanitize_error(detail)}",
                tokens_used=tokens_used,
                cost_estimate_usd=cost_retained,
            )

    def run(self, api_key: Optional[str] = None) -> dict:
        """Exécute l'analyse avec contrôle strict du plafond avant chaque appel."""
        images = self.get_images_to_process()
        self.config.total_images = len(images)
        self.config.start_time = utc_now()

        ok, estimated, msg = self.check_budget(len(images))
        self.config.estimated_cost_usd = estimated
        self.logger.info(msg)
        print(msg)
        if not ok:
            return {"success": False, "error": msg,
                    "estimated_cost_usd": estimated}

        results: List[PageResult] = []
        for i, entry in enumerate(images):
            per_call_cost, _ = conservative_call_cost(
                self.config.model, self.input_price, self.output_price, None,
                free_tier=self.free_tier,
            )
            if (self.total_cost_usd >= self.effective_cap or
                    self.total_cost_usd + per_call_cost > self.effective_cap):
                stop_msg = (
                    "ARRET AUTOMATIQUE : budget disponible insuffisant "
                    f"(cumul {self.total_cost_usd:.6f} USD + estime "
                    f"{per_call_cost:.6f} USD > plafond effectif "
                    f"{self.effective_cap:.6f} USD ; "
                    f"plafond configure {self.config.max_cost_usd:.6f} USD)."
                )
                self.logger.warning(stop_msg)
                print(stop_msg)
                break

            print(
                f"[{i + 1}/{len(images)}] Traitement: "
                f"{entry['image_file']} (page {entry['page_number']})"
            )
            result = self.process_image(entry, api_key)
            results.append(result)
            key = image_key(result.image_file, result.page_number)

            # Coût facturable : comptabilisé pour TOUT appel API réussi,
            # y compris lorsque le parsing de la réponse a échoué.
            self.total_cost_usd += result.cost_estimate_usd or 0.0
            self.checkpoint["total_cost_usd"] = round(self.total_cost_usd, 6)

            if result.api_success:
                if key not in self.checkpoint["processed_images"]:
                    self.checkpoint["processed_images"].append(key)
                if key in self.checkpoint["failed_images"]:
                    self.checkpoint["failed_images"].remove(key)
                self.checkpoint["results"][key] = page_result_to_dict(result)
                save_checkpoint(self.config.output_dir, self.checkpoint, self.checkpoint_file)
                self.logger.info("Succes: %s - %d chaussure(s)",
                                 result.image_file, len(result.shoes))
            elif result.quota_exhausted:
                # Quota gratuit epuise : ni succes ni echec permanent.
                # La page reste a traiter exactement au meme rang a la reprise.
                self.stopped_by_quota = True
                self.quota_blocked_image = key
                self.quota_retry_after_ms = result.retry_after_ms
                self.checkpoint["quota_blocked_image"] = key
                self.checkpoint["quota_blocked_at"] = utc_now()
                self.checkpoint["quota_retry_after_ms"] = result.retry_after_ms
                save_checkpoint(self.config.output_dir, self.checkpoint, self.checkpoint_file)
                quota_msg = (
                    f"QUOTA GRATUIT EPUISE sur {result.image_file} : "
                    "arret immediat, aucun nouvel essai ni changement de modele. "
                    f"Reprise a partir de {key}."
                )
                self.logger.warning(quota_msg)
                print(quota_msg)
                break
            else:
                if key not in self.checkpoint["failed_images"]:
                    self.checkpoint["failed_images"].append(key)
                save_checkpoint(self.config.output_dir, self.checkpoint, self.checkpoint_file)
                self.logger.error("Echec: %s - %s (cout comptabilise: %.6f USD)",
                                  result.image_file, result.error_message,
                                  result.cost_estimate_usd or 0.0)

            if self.config.delay_between_calls > 0 and i + 1 < len(images):
                time.sleep(self.config.delay_between_calls)

        self.results = results
        return self._export_results()

    def _export_results(self) -> dict:
        """Exporte l'ensemble des résultats cumulés du checkpoint."""
        output_path = Path(self.config.output_dir)
        output_path.mkdir(parents=True, exist_ok=True)

        csv_rows: List[dict] = []
        json_results: List[dict] = []
        failed_count = len(self.checkpoint.get("failed_images", []))

        for key in sorted(self.checkpoint["results"].keys()):
            page = self.checkpoint["results"][key]
            for s in page.get("shoes", []):
                bbox = normalize_bbox(s.get("bbox"))
                clues = normalize_clues(s.get("brand_clues"))
                status = normalize_status(s.get("verification_status"))
                brand = normalize_brand(
                    s.get("brand") if s.get("brand") is not None
                    else s.get("proposed_brand")
                )
                model = normalize_model(
                    s.get("model") if s.get("model") is not None
                    else s.get("proposed_model")
                )
                product_type = normalize_product_type(
                    s.get("product_type") if s.get("product_type") is not None
                    else s.get("shoe_type")
                )
                gender = normalize_gender(
                    s.get("gender") if s.get("gender") is not None
                    else s.get("apparent_audience")
                )
                raw_confidence = (
                    s.get("identification_confidence")
                    if s.get("identification_confidence") is not None
                    else s.get("confidence_level", 0.0)
                )
                try:
                    confidence = max(0.0, min(1.0, float(raw_confidence)))
                except (TypeError, ValueError):
                    confidence = 0.0
                product_name = build_product_name(brand, model, product_type)
                identification_status = normalize_identification_status(
                    s.get("identification_status"), brand, model
                )
                row = {
                    "shoe_id": s.get("shoe_id", ""),
                    "image_file": page.get("image_file", ""),
                    "source_pdf": page.get("source_pdf", ""),
                    "page_number": page.get("page_number", 0),
                    "supplier_reference": s.get("supplier_reference") or "",
                    "bbox_x_min": bbox[0],
                    "bbox_y_min": bbox[1],
                    "bbox_x_max": bbox[2],
                    "bbox_y_max": bbox[3],
                    "visual_observation": s.get("visual_observation", ""),
                    "visual_evidence": "; ".join(
                        normalize_clues(s.get("visual_evidence"))
                    ),
                    "brand_clues": "; ".join(clues),
                    "proposed_brand": brand or "",
                    "proposed_model": model or "",
                    "shoe_type": product_type,
                    "apparent_audience": gender if gender != "Inconnu" else "",
                    "confidence_level": confidence,
                    "verification_status": status.value,
                    "justification": s.get("justification", ""),
                    "commercial_confirmation": "",
                    "processed_at": s.get("processed_at", ""),
                    "product_name": product_name,
                    "product_type": product_type,
                    "brand": brand or "",
                    "model": model or "",
                    "gender": gender,
                    "identification_confidence": confidence,
                    "identification_status": identification_status,
                }
                csv_rows.append(row)
                json_row = dict(row)
                json_row["visual_evidence"] = normalize_clues(
                    s.get("visual_evidence")
                )
                json_results.append(json_row)

        csv_name = DRY_RUN_RESULTS_CSV if self.config.dry_run else DEFAULT_RESULTS_CSV
        json_name = DRY_RUN_RESULTS_JSON if self.config.dry_run else DEFAULT_RESULTS_JSON
        summary_name = DRY_RUN_SUMMARY_MD if self.config.dry_run else DEFAULT_SUMMARY_MD

        csv_path = output_path / csv_name
        with open(csv_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=CSV_FIELDS)
            writer.writeheader()
            writer.writerows(csv_rows)

        json_path = output_path / json_name
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "generated_at": utc_now(),
                    "result_type": "SIMULATION (dry-run, aucune analyse reelle)"
                    if self.config.dry_run else "ANALYSE REELLE",
                    "dry_run": self.config.dry_run,
                    "total_images_processed": len(self.checkpoint["processed_images"]),
                    "failed_images": failed_count,
                    "total_shoes_detected": len(json_results),
                    "total_cost_usd": round(self.total_cost_usd, 6),
                    "backend": self.config.backend,
                    "model": self.config.model,
                    "stopped_by_quota": self.stopped_by_quota,
                    "quota_blocked_image": self.quota_blocked_image,
                    "quota_retry_after_ms": self.quota_retry_after_ms,
                    "shoes": json_results,
                },
                f, ensure_ascii=False, indent=2,
            )

        status_counts: Dict[str, int] = {}
        for s in json_results:
            st = s["verification_status"]
            status_counts[st] = status_counts.get(st, 0) + 1

        title = (
            "# SIMULATION (DRY-RUN) - Rapport d'Analyse Visuelle - CHINA DEAL"
            if self.config.dry_run
            else "# Rapport d'Analyse Visuelle - Catalogue Chaussures CHINA DEAL"
        )
        md_lines = [
            title,
            "",
            "**ATTENTION : RESULTAT SIMULE. Aucune image n'a ete analysee, "
            "aucun appel API n'a ete effectue, aucun resultat n'est exporte "
            "dans les fichiers d'analyse reelle.**" if self.config.dry_run
            else "Resultats d'analyse reelle.",
            "",
            f"Genere le : {utc_now()}",
            f"Backend : {self.config.backend}",
            f"Modele utilise : {self.config.model}",
            f"Mode simulation : {self.config.dry_run}",
            f"Images traitees avec succes : {len(self.checkpoint['processed_images'])}",
            f"Images en echec : {failed_count}",
            f"Arret sur quota gratuit : {self.stopped_by_quota}"
            + (f" (reprise a `{self.quota_blocked_image}`)"
               if self.stopped_by_quota else ""),
            f"Chaussures detectees : {len(json_results)}",
            f"Cout total estime : {self.total_cost_usd:.6f} USD",
            "",
            "## Repartition par statut de verification",
            "",
            "| Statut | Nombre |",
            "|--------|--------|",
        ]
        for st, cnt in sorted(status_counts.items()):
            md_lines.append(f"| {st} | {cnt} |")
        md_lines += [
            "", "## Avertissements", "",
            "1. Les champs `proposed_brand` et `proposed_model` sont des hypotheses. "
            "Ce script ne produit JAMAIS le statut `identifie` et force "
            "`commercial_confirmation` a vide : toute confirmation commerciale "
            "doit etre realizee lors d'une etape ulterieure independante avec "
            "source verifiable.",
            "",
            "2. Le plafond de depenses est un controle preventif avec marge de "
            "securite, pas une garantie absolue : si l'API ne renvoie pas "
            "`usage.cost`, le cout reel peut etre superieur a l'estimation et "
            "facture apres l'appel.",
            "",
        ]

        summary_path = output_path / summary_name
        with open(summary_path, "w", encoding="utf-8") as f:
            f.write("\n".join(md_lines))

        return {
            "success": True,
            "csv_path": str(csv_path),
            "json_path": str(json_path),
            "summary_path": str(summary_path),
            "total_shoes": len(json_results),
            "total_cost_usd": round(self.total_cost_usd, 6),
            "stopped_by_quota": self.stopped_by_quota,
            "quota_blocked_image": self.quota_blocked_image,
            "quota_retry_after_ms": self.quota_retry_after_ms,
        }


# ---------------------------------------------------------------------------
# Point d'entree principal
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Analyse visuelle catalogue chaussures CHINA DEAL. "
            "Par defaut : simulation locale, aucun appel reseau. "
            "Ajouter --live pour autoriser l'analyse reelle avec "
            f"{OPENCODE_FREE_MODEL} (backend opencode-free, aucune cle API)."
        ),
        epilog=(
            "Exemple simulation : python scripts\\analyze_shoes_catalog.py "
            "--test --test-limit 5 | Exemple reel (gratuit) : "
            "python scripts\\analyze_shoes_catalog.py --live --max-cost 10 | "
            "Exemple reel (heritage OpenRouter) : "
            "python scripts\\analyze_shoes_catalog.py --live --backend openrouter"
        ),
    )
    parser.add_argument("--images-dir", default=DEFAULT_IMAGES_DIR)
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--backend", choices=SUPPORTED_BACKENDS,
                        default=DEFAULT_BACKEND,
                        help="Backend utilise (defaut : opencode-free, modele "
                             f"verrouille sur {OPENCODE_FREE_MODEL})")
    parser.add_argument("--opencode-transport", choices=OPENCODE_TRANSPORTS,
                        default=DEFAULT_OPENCODE_TRANSPORT,
                        help="Transport du backend opencode-free : local-api "
                             "(data URL image/jpeg explicite, defaut) ou "
                             "cli-jsonl (opt-in, evenements JSONL)")
    parser.add_argument("--model", default=None,
                        help=f"Modele (opencode-free impose {OPENCODE_FREE_MODEL})")
    parser.add_argument("--max-cost", type=float, default=10.0,
                        help="Plafond de depenses en USD (controle preventif, "
                             "pertinent pour le backend openrouter)")
    parser.add_argument("--safety-margin", type=float, default=0.20,
                        help="Marge de securite reservee, en fraction du plafond (0-0.95, defaut 0.20)")
    parser.add_argument("--batch-size", type=int, default=1,
                        help="Taille de lot (informatif : 1 image par appel)")
    parser.add_argument("--test", action="store_true",
                        help="Mode test limite a --test-limit images (simulation par defaut)")
    parser.add_argument("--test-limit", type=int, default=5,
                        help="Nombre d'images en mode test (5 ou 10 recommande)")
    parser.add_argument("--live", action="store_true",
                        help="Autorise les veritables appels (aucune cle requise "
                             "pour opencode-free ; OPENROUTER_API_KEY requis "
                             "pour --backend openrouter). Sans ce drapeau, "
                             "aucun appel ni depot n'est effectue")
    parser.add_argument("--check-tariffs", action="store_true",
                        help="Verifie les tarifs publics OpenRouter (backend openrouter uniquement)")
    parser.add_argument("--retry-failed", action="store_true",
                        help="Relance aussi les images precedemment en echec")
    parser.add_argument("--max-retries", type=int, default=3)
    parser.add_argument("--retry-delay", type=float, default=2.0)
    parser.add_argument("--delay-between-calls", type=float, default=0.5)

    args = parser.parse_args()

    if args.backend == BACKEND_OPENCODE_FREE:
        if args.model and args.model != OPENCODE_FREE_MODEL:
            print(
                f"ERREUR : le backend opencode-free impose exclusivement "
                f"{OPENCODE_FREE_MODEL}. Aucun changement de modele autorise."
            )
            sys.exit(2)
        model = OPENCODE_FREE_MODEL
        api_key = None
    else:
        if args.opencode_transport != DEFAULT_OPENCODE_TRANSPORT:
            print("ERREUR : --opencode-transport est reserve au backend opencode-free.")
            sys.exit(2)
        model = args.model or DEFAULT_OPENROUTER_MODEL
        api_key = os.environ.get("OPENROUTER_API_KEY") if args.live else None
        if args.live and not api_key:
            print("ERREUR : --live --backend openrouter exige OPENROUTER_API_KEY.")
            sys.exit(1)

    config = AnalysisConfig(
        images_dir=args.images_dir,
        output_dir=args.output_dir,
        index_file=DEFAULT_INDEX_FILE,
        model=model,
        backend=args.backend,
        opencode_transport=args.opencode_transport,
        max_cost_usd=args.max_cost,
        batch_size=args.batch_size,
        test_mode=args.test,
        test_limit=args.test_limit,
        dry_run=not args.live,
        max_retries=args.max_retries,
        retry_delay=args.retry_delay,
        delay_between_calls=args.delay_between_calls,
        retry_failed=args.retry_failed,
        check_tariffs=(args.check_tariffs or args.live) and args.backend == BACKEND_OPENROUTER,
        safety_margin=args.safety_margin,
    )

    analyzer = CatalogAnalyzer(config)
    try:
        result = analyzer.run(api_key)
    finally:
        analyzer.close()
        logging.shutdown()

    if result.get("success"):
        print("\nAnalyse terminee.")
        print(f"Backend: {config.backend} | Modele: {config.model}")
        print(f"CSV: {result['csv_path']}")
        print(f"JSON: {result['json_path']}")
        print(f"Rapport: {result['summary_path']}")
        print(f"Chaussures detectees: {result['total_shoes']}")
        print(f"Cout estime total: {result['total_cost_usd']:.6f} USD")
    else:
        print(f"\nEchec: {result.get('error')}")
        sys.exit(2)


if __name__ == "__main__":
    main()
