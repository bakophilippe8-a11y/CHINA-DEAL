#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cloudflare Workers AI adapter for Moondream 3.1."""

import base64
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

MODEL = "@cf/moondream/moondream3.1-9B-A2B"
API_ROOT = "https://api.cloudflare.com/client/v4/accounts"


def _user_env(name):
    value = os.environ.get(name)
    if value or os.name != "nt":
        return value
    # Windows user environment variables may not be inherited by an already
    # running host process. Read them without logging or exposing their values.
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
            return winreg.QueryValueEx(key, name)[0]
    except (OSError, ImportError):
        return None


def _sanitize(value):
    text = str(value)
    for secret in (_user_env("CLOUDFLARE_API_TOKEN"),):
        if secret:
            text = text.replace(secret, "[REDACTED]")
    return re.sub(r"(?i)(Bearer\s+)[A-Za-z0-9._-]+", r"\1[REDACTED]", text)


def _diagnostic(log_dir, entry, record):
    if not log_dir:
        return
    path = Path(log_dir) / "cloudflare_diagnostics.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    item = {"image_file": entry, **record}
    with path.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(item, ensure_ascii=False) + "\n")


def interpret_response(status, envelope, task="query"):
    """Classify the actual documented envelope and expose only model text."""
    if status is not None and status >= 400 or not isinstance(envelope, dict):
        classification = "format_error" if status in (400, 422) else "generation_error"
        return {"success": False, "error": _sanitize(json.dumps(envelope, ensure_ascii=False)),
                "result_status": classification, "neurons_used": None}
    outer = envelope.get("result")
    model_result = outer.get("result") if isinstance(outer, dict) else None
    usage = outer.get("usage") if isinstance(outer, dict) else None
    model_result = model_result if isinstance(model_result, dict) else {}
    usage = usage if isinstance(usage, dict) else {}
    field = "answer" if task == "query" else "caption"
    text = model_result.get(field)
    finish = model_result.get("finish_reason")
    neurons = usage.get("neurons")
    metrics = model_result.get("metrics") if isinstance(model_result.get("metrics"), dict) else {}
    tokens = usage.get("total_tokens") or metrics.get("input_tokens", 0) + metrics.get("output_tokens", 0)
    interrupted = finish in {"length", "max_tokens", "cancelled", "interrupted"}
    if envelope.get("success") is False:
        classification = "format_error" if status in (400, 422) else "generation_error"
        return {"success": False, "error": _sanitize(json.dumps(envelope.get("errors") or envelope, ensure_ascii=False)),
                "result_status": classification, "neurons_used": neurons,
                "finish_reason": finish, "tokens_used": tokens}
    if not isinstance(text, str) or not text.strip():
        return {"success": False, "error": f"Cloudflare returned no non-empty {field}",
                "result_status": "empty_response", "neurons_used": neurons,
                "finish_reason": finish, "tokens_used": tokens}
    if interrupted:
        return {"success": False, "error": "Generation stopped before completion",
                "result_status": "interrupted", "neurons_used": neurons,
                "finish_reason": finish, "tokens_used": tokens, "text": text}
    return {"success": True, "text": text, "result_status": "description",
            "finish_reason": finish, "neurons_used": neurons, "tokens_used": tokens}


def call_cloudflare(image_path, question, task="query", caption_length="long",
                    timeout=90, log_dir=None):
    """Make one Workers AI call and normalize the nested Cloudflare response."""
    account = _user_env("CLOUDFLARE_ACCOUNT_ID")
    token = _user_env("CLOUDFLARE_API_TOKEN")
    if not account or not token:
        return {"success": False, "error": "Cloudflare credentials unavailable",
                "result_status": "format_error", "cost_usd": None}
    path = Path(image_path)
    content = path.read_bytes()
    if len(content) > 8 * 1024 * 1024:
        return {"success": False, "error": "Image exceeds 8 MiB",
                "result_status": "format_error", "cost_usd": None}
    image_data = "data:image/jpeg;base64," + base64.b64encode(content).decode("ascii")
    payload = {"image": image_data, "task": task, "stream": False,
               "max_tokens": 768, "reasoning": False, "temperature": 0.0}
    if task == "query":
        payload["question"] = question
    elif task == "caption":
        payload["caption_length"] = caption_length
    else:
        return {"success": False, "error": f"Unsupported task: {task}",
                "result_status": "format_error", "cost_usd": None}

    url = f"{API_ROOT}/{account}/ai/run/{MODEL}"
    request = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}",
                 "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    started = time.monotonic()
    status = None
    raw = ""
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = response.status
            raw = response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        result = {"success": False, "error": _sanitize(exc),
                  "result_status": "generation_error", "cost_usd": None}
        _diagnostic(log_dir, path.name, {"http_status": None, "task": task,
                    "request_fields": sorted(payload), "elapsed_seconds": round(time.monotonic()-started, 3),
                    "classification": result["result_status"], "error": result["error"]})
        return result

    try:
        envelope = json.loads(raw)
    except ValueError:
        envelope = None
    if not isinstance(envelope, dict):
        result = {"success": False, "error": "Non-JSON Cloudflare response",
                  "result_status": "format_error", "cost_usd": None}
        diagnostic = {"http_status": status, "task": task, "request_fields": sorted(payload),
                      "response_raw": _sanitize(raw[:12000]), "classification": result["result_status"]}
        _diagnostic(log_dir, path.name, diagnostic)
        return result

    result = interpret_response(status, envelope, task)
    result["cost_usd"] = None
    result["raw_response"] = envelope
    finish = result.get("finish_reason")
    neurons = result.get("neurons_used")
    _diagnostic(log_dir, path.name, {
        "http_status": status, "task": task, "request_fields": sorted(payload),
        "image_bytes": len(content), "image_format": "data:image/jpeg;base64 URI",
        "elapsed_seconds": round(time.monotonic() - started, 3),
        "classification": result["result_status"], "finish_reason": finish,
        "neurons_used": neurons, "response_raw": _sanitize(raw[:16000]),
    })
    return result

