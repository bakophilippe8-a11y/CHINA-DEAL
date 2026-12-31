#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Backend `opencode-free` pour l'analyse visuelle du catalogue CHINA DEAL.

Utilise EXCLUSIVEMENT le modele gratuit OpenCode `opencode/hy4-flash-free`
via le service local OpenCode, sans cle API personnelle ni dependance a
OpenRouter. Aucune infenrence n'est lancee a l'import de ce module.

Transmission des images : le transport par defaut (`local-api`) envoie la
pièce jointe sous la forme d'une data URL explicite `data:image/jpeg;base64,...`
a l'endpoint local `/api/session/{id}/generate` (schema verifie sur l'OpenAPI
du service local). Le contenu JPEG est verifie par ses octets magiques avant
encodage, et le type MIME `image/jpeg` est explicite : aucune ambiguite de
MIME liee au drapeau CLI `--file`.

Un transport alternatif `cli-jsonl` (opt-in explicite) utilise
`opencode run --format json` et extrait le texte des evenements JSONL.
"""

import base64
import json
import os
import re
import subprocess
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

OPENCODE_FREE_MODEL = "opencode/hy4-flash-free"
OPENCODE_PROVIDER_ID = "opencode"
OPENCODE_MODEL_ID = "hy4-flash-free"
DEFAULT_OPENCODE_TRANSPORT = "local-api"
OPENCODE_TRANSPORTS = ("local-api", "cli-jsonl")
RAW_RESPONSE_LOG = "hy4_raw_responses.log"

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 Mo par image
DEFAULT_TIMEOUT_SECONDS = 120
FREE_LIMIT_MARKERS = (
    "provider.free-limit",
    "FreeUsageLimitError",
    "Free usage limit reached",
)


class OpenCodeBackendError(Exception):
    """Erreur de transport ou de configuration du service OpenCode local."""


class OpenCodeQuotaError(OpenCodeBackendError):
    """Quota gratuit atteint : aucun nouvel essai ni changement de modele."""

    def __init__(self, message: str, retry_after_ms: Optional[int] = None,
                 status_code: Optional[int] = None):
        super().__init__(message)
        self.retry_after_ms = retry_after_ms
        self.status_code = status_code


@dataclass
class JsonlResponse:
    text: str = ""
    tokens_used: int = 0
    cost_usd: float = 0.0
    error_message: Optional[str] = None
    quota_exhausted: bool = False
    retry_after_ms: Optional[int] = None


def sanitize_text(message: object, max_len: int = 500) -> str:
    """Tronque et neutralise un message sans jamais inclure de secret ni de Base64."""
    cleaned = str(message or "")
    cleaned = re.sub(r"data:[^\s\"']*;base64,[A-Za-z0-9+/=]+",
                     "[IMAGE_BASE64_REDACTED]", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]+", r"\1[REDACTED]",
                     cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(
        r"(\b(?:password|api[_-]?key|token|secret)\b[\"']?\s*[:=]\s*[\"']?)"
        r"[^\s,;}\"']+",
        r"\1[REDACTED]", cleaned, flags=re.IGNORECASE,
    )
    return cleaned[:max_len]


def sanitize_model_text(text: object, max_len: int = 4000) -> str:
    """
    Neutralise le texte brut du modele avant journalisation :
    data URL Base64, blobs Base64 longs, Bearer et affectations de secrets.
    """
    cleaned = sanitize_text(text, max_len=max_len + 1000)
    cleaned = re.sub(r"[A-Za-z0-9+/]{80,}={0,2}",
                     "[BASE64_REDACTED]", cleaned)
    return cleaned[:max_len] + ("...[TRUNC]" if len(cleaned) > max_len else "")


def log_generation_diagnostic(log_dir: Optional[str], raw_text: object,
                              status: Optional[int],
                              meta: Optional[dict] = None) -> None:
    """
    Ajoute une ligne JSONL diagnostique (texte brut neutralise, statut HTTP,
    metadonnees sans identifiants ni authentification). Ne jamais ecrire de
    Base64 image ni de mot de passe.
    """
    if not log_dir:
        return
    safe_meta = {}
    for key, value in (meta or {}).items():
        if re.search(r"key|pass|secret|auth|session|token", key, re.IGNORECASE):
            continue
        safe_meta[key] = (
            value if value is None or isinstance(value, (int, float, bool))
            else sanitize_text(value, 200)
        )
    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "model": OPENCODE_FREE_MODEL,
        "http_status": status,
        "raw_text_len": len(str(raw_text or "")),
        "raw_text": sanitize_model_text(raw_text),
        "meta": safe_meta,
    }
    path = Path(log_dir) / RAW_RESPONSE_LOG
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def validate_opencode_model(model: str) -> str:
    """Verrouille le backend sur `opencode/hy4-flash-free`, sans repli."""
    if model != OPENCODE_FREE_MODEL:
        raise OpenCodeBackendError(
            "Le backend opencode-free impose exclusivement "
            f"{OPENCODE_FREE_MODEL} (recu: {sanitize_text(model)}). "
            "Aucun basculement vers un autre modele n'est autorise."
        )
    return model


def is_free_limit_error(status: Optional[int], body: object) -> bool:
    """Detecte un quota gratuit epuise (429 ou marqueur provider.free-limit)."""
    if status == 429:
        return True
    text = str(body or "")
    return any(marker in text for marker in FREE_LIMIT_MARKERS)


def retry_after_from_body(body: object) -> Optional[int]:
    """Extrait retryAfterMs d'un corps d'erreur OpenCode, si present."""
    text = str(body or "")
    match = re.search(r'"retryAfterMs"\s*:\s*(\d+)', text)
    return int(match.group(1)) if match else None


def build_file_attachment(image_path: Path,
                          max_bytes: int = MAX_IMAGE_BYTES) -> dict:
    """
    Construit une piece jointe OpenCode avec contenu JPEG et MIME explicite.

    Le fichier est lu en memoire ; ses octets magiques sont verifies pour
    garantir la coherence entre le contenu et `image/jpeg`.
    """
    path = Path(image_path)
    if not path.is_file():
        raise OpenCodeBackendError(f"Image introuvable: {path}")
    raw = path.read_bytes()
    if len(raw) > max_bytes:
        raise OpenCodeBackendError(
            f"Image trop volumineuse ({len(raw)} octets > {max_bytes})"
        )
    if not raw.startswith(b"\xff\xd8\xff"):
        raise OpenCodeBackendError(
            f"Contenu non JPEG (octets magiques absents): {path.name}"
        )
    encoded = base64.b64encode(raw).decode("ascii")
    return {
        "uri": f"data:image/jpeg;base64,{encoded}",
        "name": path.name,
        "description": "Page du catalogue CHINA DEAL (JPEG)",
    }


def _service_credentials() -> tuple:
    """
    Retourne (url, username, password) du service OpenCode local.

    Le mot de passe est une credentielle locale de service, jamais une cle API
    personnelle ; il reste en memoire et n'est jamais journalise ni affiche.
    """
    username = os.environ.get("OPENCODE_SERVER_USERNAME", "opencode")
    url = os.environ.get("OPENCODE_SERVER_URL")
    password = os.environ.get("OPENCODE_SERVER_PASSWORD")
    state_path = Path(os.environ.get(
        "OPENCODE_SERVICE_STATE_PATH",
        Path.home() / ".local" / "state" / "opencode" / "service.json",
    ))
    if not (url and password) and state_path.is_file():
        try:
            state = json.loads(state_path.read_text(encoding="utf-8"))
            url = url or state.get("url")
            password = password or state.get("password")
        except (OSError, ValueError) as exc:
            raise OpenCodeBackendError(
                f"Configuration du service OpenCode local illisible: "
                f"{sanitize_text(exc)}"
            ) from None
    if not url:
        raise OpenCodeBackendError(
            "URL du service OpenCode local introuvable "
            "(verifier `opencode service status` ou OPENCODE_SERVER_URL)."
        )
    if not password:
        raise OpenCodeBackendError(
            "Authentification du service OpenCode local introuvable "
            "(verifier `opencode service status` ou OPENCODE_SERVER_PASSWORD)."
        )
    return url.rstrip("/"), username, password


class OpenCodeHttpError(OpenCodeBackendError):
    def __init__(self, status: int, body: str):
        super().__init__(f"HTTP {status}: {sanitize_text(body)}")
        self.status = status
        self.body = body
        self.retry_after_ms = retry_after_from_body(body)


def _request_json(url: str, username: str, password: str,
                  payload: Optional[dict] = None,
                  method: str = "GET",
                  timeout: int = DEFAULT_TIMEOUT_SECONDS,
                  meta: Optional[dict] = None) -> dict:
    """Appelle le service local avec Basic auth, sans jamais logger le secret."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    token = base64.b64encode(f"{username}:{password}".encode("utf-8")).decode("ascii")
    headers = {
        "Accept": "application/json",
        "Authorization": f"Basic {token}",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if meta is not None:
                meta["http_status"] = getattr(resp, "status", None)
                meta["content_type"] = (
                    resp.headers.get("Content-Type")
                    if hasattr(resp, "headers") else None
                )
            raw = resp.read().decode("utf-8", errors="replace").strip()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise OpenCodeHttpError(exc.code, body) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise OpenCodeBackendError(
            f"Service OpenCode local inaccessible: {sanitize_text(exc)}"
        ) from None


def _tokens_total(parsed: dict) -> int:
    tokens = parsed.get("tokens") or {}
    if isinstance(tokens, dict):
        if tokens.get("total") is not None:
            return int(tokens["total"])
        cache = tokens.get("cache") or {}
        return int(
            (tokens.get("input") or 0)
            + (tokens.get("output") or 0)
            + (tokens.get("reasoning") or 0)
            + (cache.get("read") or 0)
            + (cache.get("write") or 0)
        )
    return 0


def parse_opencode_jsonl(raw: str) -> JsonlResponse:
    """
    Extrait texte, tokens et erreurs des evenements JSONL OpenCode.

    Compatible avec `opencode run --format json` (evenements `text`,
    `step_finish`, `error`) et avec les flux SSE `session.text.delta` /
    `session.execution.failed`.
    """
    result = JsonlResponse()
    parts = []
    for line in str(raw or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("data:"):
            line = line[5:].strip()
        if not line.startswith("{"):
            continue
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        kind = event.get("type")
        part = event.get("part") if isinstance(event.get("part"), dict) else {}
        data = event.get("data") if isinstance(event.get("data"), dict) else {}
        err = event.get("error") if isinstance(event.get("error"), dict) else {}
        if kind == "text" and part.get("type") == "text":
            parts.append(str(part.get("text", "")))
        elif kind in ("session.text.delta", "session.text.ended"):
            delta = data.get("text") or data.get("delta")
            if delta:
                parts.append(str(delta))
        elif kind == "step_finish":
            result.tokens_used += _tokens_total(part)
            try:
                result.cost_usd += float(part.get("cost") or 0.0)
            except (TypeError, ValueError):
                pass
        elif kind in ("error", "session.execution.failed"):
            detail = err or data.get("error") or event
            message = detail.get("message") or event.get("message") or str(detail)
            result.error_message = sanitize_text(message)
            result.quota_exhausted = is_free_limit_error(
                detail.get("status"), detail
            )
            result.retry_after_ms = (
                detail.get("retryAfterMs")
                or event.get("retryAfterMs")
                or retry_after_from_body(json.dumps(detail, ensure_ascii=False))
            )
            if result.retry_after_ms is not None:
                result.retry_after_ms = int(result.retry_after_ms)
    result.text = "".join(parts)
    return result


def find_opencode_cli() -> str:
    """Localise le binaire CLI OpenCode fonctionnel (jamais le shim npm casse)."""
    env_path = os.environ.get("OPENCODE_CLI")
    candidates = []
    if env_path:
        candidates.append(Path(env_path))
    roaming = os.environ.get("APPDATA")
    if roaming:
        cli_root = Path(roaming) / "rune-opencode.stable" / "cli"
        if cli_root.is_dir():
            candidates.extend(sorted(cli_root.glob("*/opencode-cli.exe"), reverse=True))
        candidates.append(Path(roaming) / "rune-opencode.stable" / "opencode-cli.exe")
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidates.append(
            Path(local) / "Programs" / "ai.opencode.desktop" / "opencode-cli.exe"
        )
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    raise OpenCodeBackendError(
        "CLI OpenCode introuvable (definir OPENCODE_CLI ou verifier l'installation)."
    )


def _call_local_api(model: str, prompt: str, image_path: Path,
                    timeout: int, log_dir: Optional[str] = None) -> dict:
    """Transport principal : data URL JPEG explicite via l'API locale."""
    attachment = build_file_attachment(image_path)
    url, username, password = _service_credentials()
    session_meta = {}
    created = _request_json(
        f"{url}/api/session", username, password,
        {
            "model": {
                "id": OPENCODE_MODEL_ID,
                "providerID": OPENCODE_PROVIDER_ID,
            },
            "title": "CHINA DEAL - analyse catalogue",
        },
        method="POST", timeout=timeout, meta=session_meta,
    )
    session_id = (created.get("data") or {}).get("id")
    if not session_id:
        log_generation_diagnostic(
            log_dir, "", session_meta.get("http_status"),
            {"error": "creation de session sans identifiant",
             "response_keys": sorted(created.keys())},
        )
        raise OpenCodeBackendError("Creation de session OpenCode sans identifiant.")
    gen_meta = {}
    generated = _request_json(
        f"{url}/api/session/{session_id}/generate", username, password,
        {"prompt": prompt, "files": [attachment]},
        method="POST", timeout=timeout, meta=gen_meta,
    )
    raw_data = generated.get("data")
    data = raw_data if isinstance(raw_data, dict) else {}
    raw_text = data.get("text")
    text = "" if raw_text is None else str(raw_text)
    generation_meta = {
        "session_http_status": session_meta.get("http_status"),
        "generate_http_status": gen_meta.get("http_status"),
        "content_type": gen_meta.get("content_type"),
        "response_keys": sorted(generated.keys()),
        "data_keys": sorted(data.keys()),
        "tokens": data.get("tokens"),
        "cost": data.get("cost"),
        "text_len": len(text),
    }
    log_generation_diagnostic(
        log_dir, text, gen_meta.get("http_status"), generation_meta
    )
    return {
        "success": True,
        "data": {"choices": [{"message": {"content": text}}]},
        "tokens_used": _tokens_total(data),
        "cost_usd": 0.0,
        "error": None,
        "quota_exhausted": False,
        "retry_after_ms": None,
        "http_status": gen_meta.get("http_status"),
        "generation_meta": generation_meta,
        "raw_text_excerpt": sanitize_model_text(text, 500),
    }


def _call_cli_jsonl(model: str, prompt: str, image_path: Path,
                    timeout: int, log_dir: Optional[str] = None) -> dict:
    """Transport optionnel : CLI `--format json`, extraction des evenements JSONL."""
    cmd = [
        find_opencode_cli(), "run",
        "--model", model,
        "--format", "json",
        "--file", str(image_path),
        prompt,
    ]
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            encoding="utf-8", errors="replace",
            timeout=timeout, check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise OpenCodeBackendError(
            f"Invocation CLI OpenCode impossible: {sanitize_text(exc)}"
        ) from None
    parsed = parse_opencode_jsonl(proc.stdout)
    cli_meta = {
        "cli_returncode": proc.returncode,
        "tokens_used": parsed.tokens_used,
        "cost_usd": parsed.cost_usd,
        "text_len": len(parsed.text),
        "error_message": parsed.error_message,
        "quota_exhausted": parsed.quota_exhausted,
    }
    log_generation_diagnostic(log_dir, parsed.text, None, cli_meta)
    if parsed.quota_exhausted:
        raise OpenCodeQuotaError(
            parsed.error_message or "Quota gratuit OpenCode epuise.",
            retry_after_ms=parsed.retry_after_ms,
            status_code=429,
        )
    if proc.returncode != 0 or parsed.error_message or not parsed.text:
        detail = parsed.error_message or proc.stderr.strip() or (
            f"code de sortie {proc.returncode}, aucune reponse textuelle"
        )
        raise OpenCodeBackendError(f"Reponse CLI OpenCode invalide: {sanitize_text(detail)}")
    return {
        "success": True,
        "data": {"choices": [{"message": {"content": parsed.text}}]},
        "tokens_used": parsed.tokens_used,
        "cost_usd": parsed.cost_usd,
        "error": None,
        "quota_exhausted": False,
        "retry_after_ms": None,
        "http_status": None,
        "generation_meta": cli_meta,
        "raw_text_excerpt": sanitize_model_text(parsed.text, 500),
    }


def call_opencode_free(model: str, prompt: str, image_path: Path,
                       transport: str = DEFAULT_OPENCODE_TRANSPORT,
                       timeout: int = DEFAULT_TIMEOUT_SECONDS,
                       log_dir: Optional[str] = None) -> dict:
    """
    Appelle le modele gratuit verrouille, sans retry ni basculement de modele.

    Retourne le meme contrat de resultat que `call_openrouter_api`, avec en
    plus `quota_exhausted`, `retry_after_ms`, `http_status`, `generation_meta`
    et `raw_text_excerpt` pour le diagnostic.
    """
    validate_opencode_model(model)
    if transport not in OPENCODE_TRANSPORTS:
        raise OpenCodeBackendError(
            f"Transport OpenCode inconnu: {sanitize_text(transport)}"
        )
    try:
        if transport == "local-api":
            return _call_local_api(model, prompt, image_path, timeout, log_dir)
        return _call_cli_jsonl(model, prompt, image_path, timeout, log_dir)
    except OpenCodeHttpError as exc:
        log_generation_diagnostic(
            log_dir, "", exc.status,
            {"error": sanitize_text(str(exc)), "retry_after_ms": exc.retry_after_ms},
        )
        if is_free_limit_error(exc.status, exc.body):
            raise OpenCodeQuotaError(
                f"Quota gratuit OpenCode epuise (HTTP {exc.status}): "
                f"{sanitize_text(exc.body)}",
                retry_after_ms=exc.retry_after_ms,
                status_code=exc.status,
            ) from None
        raise OpenCodeBackendError(sanitize_text(str(exc))) from None
    except OpenCodeQuotaError as exc:
        log_generation_diagnostic(
            log_dir, "", exc.status_code,
            {"error": sanitize_text(str(exc)), "retry_after_ms": exc.retry_after_ms},
        )
        raise
    except OpenCodeBackendError as exc:
        log_generation_diagnostic(
            log_dir, "", None, {"error": sanitize_text(str(exc))}
        )
        raise


def quota_result(exc: OpenCodeQuotaError) -> dict:
    """Convertit une erreur de quota en resultat interpretable par le script."""
    return {
        "success": False,
        "data": None,
        "tokens_used": 0,
        "cost_usd": 0.0,
        "error": sanitize_text(str(exc)),
        "quota_exhausted": True,
        "retry_after_ms": exc.retry_after_ms,
    }
