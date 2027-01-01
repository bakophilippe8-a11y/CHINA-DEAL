#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tests unitaires hors ligne pour scripts/analyze_shoes_catalog.py
et scripts/opencode_free_backend.py.

Aucun appel API, aucun quota consomme, aucune cle, aucun cout, aucune image
de catalogue reelle. Les transports et reponses sont remplaces par des doubles
deterministes.
"""

import base64
import csv
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "analyze_shoes_catalog.py"
BACKEND_SCRIPT = ROOT / "scripts" / "opencode_free_backend.py"

bspec = importlib.util.spec_from_file_location("opencode_free_backend", BACKEND_SCRIPT)
ofb = importlib.util.module_from_spec(bspec)
bspec.loader.exec_module(ofb)
sys.modules["opencode_free_backend"] = ofb

spec = importlib.util.spec_from_file_location("analyze_shoes_catalog", SCRIPT)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def make_synthetic_dataset(tmp: Path, count: int = 5) -> tuple:
    """Cree des fichiers JPG synthetiques (pas des images de catalogue)."""
    imgs = tmp / "images"
    imgs.mkdir(parents=True, exist_ok=True)
    lines = ["PDF -> Pages mapping:", f"  Synthetic catalog: {count} pages",
             "", "Image list:", "-" * 60]
    for i in range(1, count + 1):
        name = f"synthetic_page_{i}.jpg"
        (imgs / name).write_bytes(b"\xff\xd8\xff\xe0" + b"\x00" * 32 + b"\xff\xd9")
        lines.append(f"  {name} (from Synthetic catalog, page {i})")
    (imgs / "index.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return imgs, tmp / "out"


def make_config(images_dir: Path, output_dir: Path, **overrides):
    base = dict(
        images_dir=str(images_dir),
        output_dir=str(output_dir),
        index_file="index.txt",
        model=m.DEFAULT_MODEL,
        backend=m.DEFAULT_BACKEND,
        opencode_transport=m.DEFAULT_OPENCODE_TRANSPORT,
        max_cost_usd=10.0,
        batch_size=1,
        test_mode=False,
        test_limit=5,
        dry_run=False,
        max_retries=0,
        retry_delay=0.0,
        delay_between_calls=0.0,
        retry_failed=False,
        check_tariffs=False,
        safety_margin=0.20,
    )
    base.update(overrides)
    return m.AnalysisConfig(**base)


class FakeBackend:
    """Double de call_backend : aucun reseau, aucune infeference."""

    def __init__(self, responses=None, cost_usd=0.0004, events=None,
                 quota_on_call=None, retry_after_ms=3776000,
                 http_status=200, generation_meta=None, raw_text_excerpt=""):
        self.responses = responses
        self.cost_usd = cost_usd
        self.calls = 0
        self.events = events if events is not None else []
        self.recorded = []
        self.quota_on_call = quota_on_call
        self.retry_after_ms = retry_after_ms
        self.http_status = http_status
        self.generation_meta = generation_meta
        self.raw_text_excerpt = raw_text_excerpt

    def __call__(self, backend, model, prompt, image_path, api_key=None,
                 max_retries=3, retry_delay=2.0,
                 opencode_transport=m.DEFAULT_OPENCODE_TRANSPORT, timeout=90,
                 log_dir=None):
        self.calls += 1
        self.events.append("api_call")
        self.recorded.append({
            "backend": backend,
            "model": model,
            "prompt": prompt,
            "image_path": image_path,
            "api_key": api_key,
            "transport": opencode_transport,
        })
        if self.quota_on_call == self.calls:
            return {
                "success": False,
                "data": None,
                "tokens_used": 0,
                "cost_usd": 0.0,
                "error": "provider.free-limit: Free usage limit reached",
                "quota_exhausted": True,
                "retry_after_ms": self.retry_after_ms,
            }
        if isinstance(self.responses, list):
            content = self.responses[min(self.calls - 1, len(self.responses) - 1)]
        else:
            content = self.responses
        return {
            "success": True,
            "data": {"choices": [{"message": {"content": content}}]},
            "tokens_used": 1000,
            "cost_usd": self.cost_usd,
            "error": None,
            "quota_exhausted": False,
            "retry_after_ms": None,
            "http_status": self.http_status,
            "generation_meta": self.generation_meta,
            "raw_text_excerpt": self.raw_text_excerpt,
        }


class CommercialConfirmationTests(unittest.TestCase):
    def setUp(self):
        self._orig_backend = m.call_backend
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(Path(self.tmp.name), 1)
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def test_forged_commercial_confirmation_never_identified(self):
        """Une fausse confirmation commerciale ne peut jamais produire IDENTIFIED."""
        forged = json.dumps({
            "shoes": [{
                "shoe_index": 1,
                "bbox": [0.1, 0.1, 0.9, 0.9],
                "visual_observation": "Basket blanche avec logo partiellement lisible.",
                "brand_clues": ["logo partiel"],
                "proposed_brand": "Nike",
                "proposed_model": "Air Force 1",
                "shoe_type": "baskets",
                "apparent_audience": "unisexe",
                "confidence_level": 0.7,
                "verification_status": "identifié",
                "justification": "Fausse confirmation commerciale injectee par le modele.",
                "commercial_confirmation": "https://faux-site-commercial.example/nike-af1",
            }]
        })
        m.call_backend = FakeBackend(responses=forged)
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir)
        )
        entry = m.read_index(str(self.images_dir))[0]
        result = self.analyzer.process_image(entry, None)

        self.assertTrue(result.api_success)
        self.assertEqual(len(result.shoes), 1)
        shoe = result.shoes[0]
        self.assertIsNone(shoe.commercial_confirmation,
                          "commercial_confirmation doit etre forcee a None")
        self.assertNotEqual(shoe.verification_status, m.ShoeStatus.IDENTIFIED)
        self.assertEqual(shoe.verification_status, m.ShoeStatus.PROBABLE)
        self.assertEqual(shoe.proposed_brand, "Nike",
                         "l'hypothese doit etre preservee")
        self.assertEqual(shoe.proposed_model, "Air Force 1",
                         "l'hypothese doit etre preservee")

        # Verification des exports (checkpoint + CSV/JSON)
        self.analyzer.checkpoint["processed_images"].append("synthetic_page_1.jpg_p1")
        self.analyzer.checkpoint["results"]["synthetic_page_1.jpg_p1"] = (
            m.page_result_to_dict(result)
        )
        self.assertIsNone(
            self.analyzer.checkpoint["results"]["synthetic_page_1.jpg_p1"]
            ["shoes"][0]["commercial_confirmation"]
        )
        exported = self.analyzer._export_results()
        with open(exported["json_path"], encoding="utf-8") as f:
            data = json.load(f)
        row = data["shoes"][0]
        self.assertEqual(row["commercial_confirmation"], "")
        self.assertEqual(row["verification_status"], "probable")

    def test_identified_status_downgraded_without_independent_verification(self):
        """Tout alias 'identifié'/'confirmé' est rétrogradé sans vérification indépendante."""
        for raw in ("identifié", "identifie", "identified", "confirmé",
                    "confirme", "confirmed", "vérifié", "verified"):
            with self.subTest(raw=raw):
                self.assertEqual(m.normalize_status(raw), m.ShoeStatus.PROBABLE)
        self.assertEqual(m.normalize_status("non identifié"),
                         m.ShoeStatus.NOT_IDENTIFIED)
        self.assertEqual(m.normalize_status("probable"), m.ShoeStatus.PROBABLE)


class BudgetControlTests(unittest.TestCase):
    def setUp(self):
        self._orig_backend = m.call_backend
        self._orig_conservative = m.conservative_call_cost
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(Path(self.tmp.name), 5)
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        m.conservative_call_cost = self._orig_conservative
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def _openrouter_config(self, **overrides):
        base = dict(backend=m.BACKEND_OPENROUTER,
                    model=m.DEFAULT_OPENROUTER_MODEL)
        base.update(overrides)
        return make_config(self.images_dir, self.out_dir, **base)

    def test_budget_checked_before_each_new_call(self):
        """Le budget est vérifié avant CHAQUE nouvel appel API."""
        events = []
        fake = FakeBackend(
            responses=json.dumps({"shoes": []}), cost_usd=0.0004, events=events
        )
        m.call_backend = fake

        def traced_conservative(model, inp, out, api_cost, free_tier=False):
            events.append("budget_check")
            return self._orig_conservative(model, inp, out, api_cost,
                                           free_tier=free_tier)

        m.conservative_call_cost = traced_conservative
        self.analyzer = m.CatalogAnalyzer(
            self._openrouter_config(max_cost_usd=10.0, safety_margin=0.20)
        )
        self.analyzer.run("fake-key-never-sent")

        checks = events.count("budget_check")
        calls = events.count("api_call")
        self.assertGreater(calls, 0)
        self.assertGreaterEqual(checks, calls,
                                "un contrôle budget doit précéder chaque appel")
        self.assertEqual(events[0], "budget_check",
                         "le premier evenement doit etre un controle budget")
        for idx, ev in enumerate(events):
            if ev == "api_call":
                self.assertEqual(events[idx - 1], "budget_check")

    def test_processing_stops_when_budget_insufficient(self):
        """Le traitement s'arrête dès que le budget disponible est insuffisant."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}), cost_usd=0.0004)
        m.call_backend = fake
        self.analyzer = m.CatalogAnalyzer(
            self._openrouter_config(max_cost_usd=0.0014, safety_margin=0.0)
        )
        self.analyzer.run("fake-key-never-sent")
        self.assertLess(fake.calls, 5, "doit s'arreter avant la fin des 5 images")
        self.assertGreater(fake.calls, 0)
        self.assertLessEqual(self.analyzer.total_cost_usd,
                             self.analyzer.effective_cap)

    def test_stop_immediately_when_cumulative_cost_reaches_cap(self):
        """Aucun appel si le cumul depasse deja le plafond effectif."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}), cost_usd=0.0004)
        m.call_backend = fake
        self.analyzer = m.CatalogAnalyzer(
            self._openrouter_config(max_cost_usd=0.01, safety_margin=0.20)
        )
        self.analyzer.total_cost_usd = self.analyzer.effective_cap
        self.analyzer.checkpoint["total_cost_usd"] = self.analyzer.total_cost_usd
        self.analyzer.run("fake-key-never-sent")
        self.assertEqual(fake.calls, 0)

    def test_conservative_cost_when_api_cost_unknown(self):
        """Sans usage.cost, une estimation conservatrice est retenue (backend payant)."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}), cost_usd=None)
        m.call_backend = fake
        self.analyzer = m.CatalogAnalyzer(self._openrouter_config())
        entry = m.read_index(str(self.images_dir))[0]
        result = self.analyzer.process_image(entry, "fake-key-never-sent")
        self.assertTrue(result.api_success)
        self.assertGreater(result.cost_estimate_usd, 0.0)

    def test_effective_budget_cap_respects_safety_margin(self):
        self.assertEqual(m.effective_budget_cap(10.0, 0.20), 8.0)
        self.assertEqual(m.effective_budget_cap(10.0, 0.0), 10.0)


class DryRunIsolationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 5
        )
        self.analyzer = None

    def tearDown(self):
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def test_dry_run_never_touches_real_checkpoint_or_exports(self):
        """Un dry-run n'écrit jamais dans le checkpoint ni les exports réels."""
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        dry_run=True, test_mode=True, test_limit=5)
        )
        self.analyzer.run(None)

        out = self.out_dir
        self.assertTrue((out / "checkpoint_dry_run.json").exists())
        self.assertFalse((out / "checkpoint.json").exists(),
                         "le checkpoint reel ne doit pas etre cree par un dry-run")
        self.assertTrue((out / "identifications_dry_run.json").exists())
        self.assertFalse((out / "identifications.json").exists(),
                         "les exports reels ne doivent pas etre crees par un dry-run")
        self.assertFalse((out / "rapport_global.md").exists())

        with open(out / "identifications_dry_run.json", encoding="utf-8") as f:
            data = json.load(f)
        self.assertTrue(data["dry_run"])
        self.assertIn("SIMULATION", data["result_type"])
        self.assertEqual(data["total_images_processed"], 5)
        summary = (out / "rapport_global_dry_run.md").read_text(encoding="utf-8")
        self.assertIn("SIMULATION (DRY-RUN)", summary)
        self.assertIn("Aucune image n'a ete analysee", summary)

    def test_real_analysis_can_start_from_beginning_after_dry_run(self):
        """Après un dry-run de 5 pages, une analyse réelle reprend depuis le début."""
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        dry_run=True, test_mode=True, test_limit=5)
        )
        self.analyzer.run(None)
        dry_cp_before = (self.out_dir / "checkpoint_dry_run.json").read_bytes()
        self.analyzer.close()
        self.analyzer = None

        orig_backend = m.call_backend
        fake = FakeBackend(responses=json.dumps({"shoes": []}))
        m.call_backend = fake
        try:
            real = m.CatalogAnalyzer(
                make_config(self.images_dir, self.out_dir,
                            dry_run=False, test_mode=True, test_limit=5)
            )
            self.analyzer = real
            self.assertEqual(len(real.get_images_to_process()), 5,
                             "les 5 pages doivent rester a traiter en mode reel")
            real.run(None)
            self.assertEqual(fake.calls, 5)
            for rec in fake.recorded:
                self.assertEqual(rec["backend"], m.BACKEND_OPENCODE_FREE)
                self.assertEqual(rec["model"], m.OPENCODE_FREE_MODEL)
                self.assertIsNone(rec["api_key"])
            with open(self.out_dir / "checkpoint.json", encoding="utf-8") as f:
                real_cp = json.load(f)
            self.assertEqual(len(real_cp["processed_images"]), 5)
            self.assertEqual(
                (self.out_dir / "checkpoint_dry_run.json").read_bytes(),
                dry_cp_before,
                "le checkpoint dry-run ne doit pas etre modifie par une analyse reelle",
            )
            with open(self.out_dir / "identifications.json", encoding="utf-8") as f:
                real_json = json.load(f)
            self.assertFalse(real_json["dry_run"])
            self.assertEqual(real_json["result_type"], "ANALYSE REELLE")
        finally:
            m.call_backend = orig_backend


class ParseFailureBillingTests(unittest.TestCase):
    def setUp(self):
        self._orig_backend = m.call_backend
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 3
        )
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def _openrouter_config(self, **overrides):
        base = dict(backend=m.BACKEND_OPENROUTER,
                    model=m.DEFAULT_OPENROUTER_MODEL)
        base.update(overrides)
        return make_config(self.images_dir, self.out_dir, **base)

    def test_billable_api_call_counted_even_when_parsing_fails(self):
        """Un appel API réussi mais au JSON invalide reste comptabilisé."""
        m.call_backend = FakeBackend(responses="{json invalide", cost_usd=0.0004)
        self.analyzer = m.CatalogAnalyzer(
            self._openrouter_config(dry_run=False)
        )
        entry = m.read_index(str(self.images_dir))[0]
        result = self.analyzer.process_image(entry, "fake-key-never-sent")

        self.assertFalse(result.api_success)
        self.assertIn("Erreur parsing", result.error_message)
        self.assertEqual(result.cost_estimate_usd, 0.0004)
        self.assertEqual(result.tokens_used, 1000)

    def test_failed_parses_still_update_cumulative_cost_and_stop_at_cap(self):
        """Le cumul inclut les échecs de parsing et déclenche l'arrêt au plafond."""
        m.call_backend = FakeBackend(responses="NOT_JSON", cost_usd=0.0004)
        self.analyzer = m.CatalogAnalyzer(
            self._openrouter_config(dry_run=False, max_cost_usd=0.001,
                                    safety_margin=0.0)
        )
        self.analyzer.run("fake-key-never-sent")
        self.assertEqual(self.analyzer.total_cost_usd, 0.0008)
        with open(self.out_dir / "checkpoint.json", encoding="utf-8") as f:
            cp = json.load(f)
        self.assertEqual(cp["total_cost_usd"], 0.0008)
        self.assertEqual(len(cp["failed_images"]), 2)
        self.assertEqual(len(cp["processed_images"]), 0)


class DefaultModeNoApiCallTests(unittest.TestCase):
    def setUp(self):
        self._orig_backend = m.call_backend
        self._orig_argv = sys.argv
        self._orig_key = os.environ.pop("OPENROUTER_API_KEY", None)
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 3
        )

    def tearDown(self):
        m.call_backend = self._orig_backend
        sys.argv = self._orig_argv
        if self._orig_key is not None:
            os.environ["OPENROUTER_API_KEY"] = self._orig_key
        self.tmp.cleanup()

    def test_default_mode_triggers_no_api_call(self):
        """Sans --live, main() ne declenche aucun appel API et aucun cout."""
        def forbidden_fail(*a, **kw):
            raise AssertionError("call_backend ne doit jamais etre appele")
        m.call_backend = forbidden_fail
        sys.argv = [
            "analyze_shoes_catalog.py",
            "--images-dir", str(self.images_dir),
            "--output-dir", str(self.out_dir),
            "--test", "--test-limit", "3",
        ]
        with contextlib.redirect_stdout(io.StringIO()):
            m.main()

        self.assertTrue((self.out_dir / "checkpoint_dry_run.json").exists())
        self.assertFalse((self.out_dir / "checkpoint.json").exists())
        with open(self.out_dir / "identifications_dry_run.json", encoding="utf-8") as f:
            data = json.load(f)
        self.assertTrue(data["dry_run"])
        self.assertEqual(data["total_cost_usd"], 0.0)
        self.assertEqual(data["total_images_processed"], 3)

    def test_help_documents_default_simulation_and_no_dry_run_option(self):
        """L'aide ne presente pas --dry-run et documente le backend gratuit."""
        sys.argv = ["analyze_shoes_catalog.py", "--help"]
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            with self.assertRaises(SystemExit) as ctx:
                m.main()
        self.assertEqual(ctx.exception.code, 0)
        help_text = buf.getvalue()
        self.assertNotIn("--dry-run", help_text)
        self.assertIn("--live", help_text)
        self.assertIn("--backend", help_text)
        self.assertIn("opencode-free", help_text)
        self.assertIn("simulation", help_text.lower())

    def test_unrecognized_dry_run_option_is_rejected(self):
        """--dry-run n'est pas une option reconnue (coherence documentation/CLI)."""
        sys.argv = [
            "analyze_shoes_catalog.py", "--test", "--test-limit", "5", "--dry-run"
        ]
        buf = io.StringIO()
        with contextlib.redirect_stderr(buf):
            with self.assertRaises(SystemExit) as ctx:
                m.main()
        self.assertEqual(ctx.exception.code, 2)
        self.assertIn("unrecognized arguments: --dry-run", buf.getvalue())


class StaticSafetyTests(unittest.TestCase):
    def test_no_secret_in_source(self):
        src = SCRIPT.read_text(encoding="utf-8")
        backend_src = BACKEND_SCRIPT.read_text(encoding="utf-8")
        self.assertNotIn("sk-", src)
        self.assertNotIn("sb_secret_", src)
        self.assertNotIn("sk-", backend_src)
        self.assertNotIn("sb_secret_", backend_src)
        self.assertIn('os.environ.get("OPENROUTER_API_KEY")', src)
        self.assertNotIn("print(api_key", src)

    def test_index_and_bbox(self):
        self.assertEqual(m.normalize_bbox([10, 20, 90, 80]), [0.1, 0.2, 0.9, 0.8])
        self.assertEqual(m.normalize_bbox([-1, -0.5, 2, 1.5]), [0.0, 0.0, 1.0, 1.0])
        self.assertEqual(m.normalize_bbox(["a", "b"]), [0.0, 0.0, 1.0, 1.0])


class OpenCodeFreeBackendTests(unittest.TestCase):
    """Tests du backend `opencode-free` (Hy4.1 uniquement), 100% hors ligne."""

    def setUp(self):
        self._orig_backend = m.call_backend
        self._orig_argv = sys.argv
        self._env_backup = {
            k: os.environ.pop(k, None)
            for k in ("OPENROUTER_API_KEY", "DEEPSEEK_API_KEY", "OPENCODE_API_KEY",
                      "OPENCODE_ZEN_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY")
        }
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 5
        )
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        sys.argv = self._orig_argv
        for k, v in self._env_backup.items():
            if v is not None:
                os.environ[k] = v
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def _config(self, **overrides):
        return make_config(self.images_dir, self.out_dir, **overrides)

    def test_default_backend_and_model_locked_to_hy4(self):
        self.assertEqual(m.DEFAULT_BACKEND, m.BACKEND_OPENCODE_FREE)
        self.assertEqual(m.OPENCODE_FREE_MODEL, "opencode/hy4-flash-free")
        self.assertEqual(m.DEFAULT_MODEL, "opencode/hy4-flash-free")
        self.assertEqual(m.DEFAULT_OPENCODE_TRANSPORT, "local-api")
        with self.assertRaises(ofb.OpenCodeBackendError):
            ofb.validate_opencode_model("opencode/deepseek-v4.1-flash-free")
        with self.assertRaises(ofb.OpenCodeBackendError):
            self.analyzer = m.CatalogAnalyzer(
                self._config(model="opencode/deepseek-v4.1-flash-free")
            )

    def test_main_live_opencode_free_requires_no_api_key(self):
        """--live --backend opencode-free fonctionne sans aucune cle API."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}))
        m.call_backend = fake
        sys.argv = [
            "analyze_shoes_catalog.py",
            "--images-dir", str(self.images_dir),
            "--output-dir", str(self.out_dir),
            "--live", "--test", "--test-limit", "1",
        ]
        with contextlib.redirect_stdout(io.StringIO()):
            m.main()
        self.assertEqual(fake.calls, 1)
        rec = fake.recorded[0]
        self.assertEqual(rec["backend"], "opencode-free")
        self.assertEqual(rec["model"], "opencode/hy4-flash-free")
        self.assertIsNone(rec["api_key"])
        self.assertEqual(rec["transport"], "local-api")

    def test_main_rejects_other_model_for_opencode_free(self):
        """Aucun basculement vers un autre modele n'est accepte."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}))
        m.call_backend = fake
        sys.argv = [
            "analyze_shoes_catalog.py", "--live",
            "--images-dir", str(self.images_dir),
            "--output-dir", str(self.out_dir),
            "--model", "opencode/deepseek-v4.1-flash-free",
            "--test", "--test-limit", "1",
        ]
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            with self.assertRaises(SystemExit) as ctx:
                m.main()
        self.assertEqual(ctx.exception.code, 2)
        self.assertIn("opencode/hy4-flash-free", buf.getvalue())
        self.assertEqual(fake.calls, 0)

    def test_attachment_preserves_jpeg_mime_and_bytes(self):
        """La piece jointe conserve explicitement le MIME image/jpeg et les octets."""
        jpg = self.images_dir / "synthetic_page_1.jpg"
        original = jpg.read_bytes()
        attachment = ofb.build_file_attachment(jpg)
        self.assertEqual(attachment["name"], "synthetic_page_1.jpg")
        self.assertTrue(attachment["uri"].startswith("data:image/jpeg;base64,"))
        encoded = attachment["uri"].split(",", 1)[1]
        self.assertEqual(base64.b64decode(encoded), original)

        bad = self.images_dir / "not_a_jpeg.jpg"
        bad.write_bytes(b"plain text, not a JPEG")
        with self.assertRaises(ofb.OpenCodeBackendError):
            ofb.build_file_attachment(bad)

    def test_local_api_request_uses_explicit_jpeg_data_url(self):
        """Le payload local porte le model Ref Hy4 et une data URL image/jpeg."""
        requests = []

        def fake_request_json(url, username, password, payload=None,
                              method="GET", timeout=ofb.DEFAULT_TIMEOUT_SECONDS,
                              meta=None):
            requests.append((url, method, payload, username, bool(password)))
            if meta is not None:
                meta["http_status"] = 200
                meta["content_type"] = "application/json"
            if url.endswith("/api/session"):
                return {"data": {"id": "ses_test_offline"}}
            return {"data": {
                "text": json.dumps({"shoes": []}),
                "tokens": {"input": 100, "output": 50, "reasoning": 0,
                           "cache": {"read": 0, "write": 0}},
                "cost": 0,
            }}

        orig = ofb._request_json
        ofb._request_json = fake_request_json
        try:
            result = ofb.call_opencode_free(
                "opencode/hy4-flash-free", "Prompt test",
                self.images_dir / "synthetic_page_1.jpg",
            )
        finally:
            ofb._request_json = orig

        self.assertTrue(result["success"])
        self.assertEqual(result["tokens_used"], 150)
        self.assertEqual(result["cost_usd"], 0.0)
        self.assertEqual(len(requests), 2)
        self.assertEqual(requests[0][1], "POST")
        self.assertEqual(requests[0][2]["model"],
                         {"id": "hy4-flash-free", "providerID": "opencode"})
        self.assertTrue(requests[0][4], "credentielle locale de service present")
        self.assertEqual(requests[1][1], "POST")
        self.assertEqual(requests[1][2]["prompt"], "Prompt test")
        files = requests[1][2]["files"]
        self.assertEqual(len(files), 1)
        self.assertTrue(files[0]["uri"].startswith("data:image/jpeg;base64,"))
        self.assertEqual(
            base64.b64decode(files[0]["uri"].split(",", 1)[1]),
            (self.images_dir / "synthetic_page_1.jpg").read_bytes(),
        )

    def test_http_429_provider_free_limit_converted_to_quota_error(self):
        """HTTP 429 / provider.free-limit remonte OpenCodeQuotaError sans retry."""
        body = json.dumps({
            "error": {"type": "FreeUsageLimitError",
                      "message": "Free usage limit reached"},
            "retryAfterMs": 3776000,
        }).encode("utf-8")

        def fake_urlopen(*a, **kw):
            raise urllib.error.HTTPError(
                "http://127.0.0.1:28894/api/session", 429,
                "Too Many Requests", {}, io.BytesIO(body),
            )

        orig = ofb.urllib.request.urlopen
        ofb.urllib.request.urlopen = fake_urlopen
        try:
            with self.assertRaises(ofb.OpenCodeQuotaError) as ctx:
                ofb.call_opencode_free(
                    "opencode/hy4-flash-free", "Prompt test",
                    self.images_dir / "synthetic_page_1.jpg",
                )
        finally:
            ofb.urllib.request.urlopen = orig
        self.assertEqual(ctx.exception.status_code, 429)
        self.assertEqual(ctx.exception.retry_after_ms, 3776000)
        converted = ofb.quota_result(ctx.exception)
        self.assertTrue(converted["quota_exhausted"])

    def test_jsonl_extraction_text_tokens_and_quota_error(self):
        """Extraction des evenements JSONL (texte, tokens, erreur de quota)."""
        lines = [
            json.dumps({"type": "step_start", "sessionID": "ses_x"}),
            json.dumps({"type": "text", "part": {"type": "text", "text": '{"shoes":'}}),
            json.dumps({"type": "text", "part": {"type": "text", "text": '[]}'}}),
            json.dumps({"type": "step_finish", "part": {
                "cost": 0.0,
                "tokens": {"input": 12, "output": 3, "reasoning": 0,
                           "cache": {"read": 0, "write": 0}},
            }}),
        ]
        parsed = ofb.parse_opencode_jsonl("\n".join(lines))
        self.assertEqual(parsed.text, '{"shoes":[]}')
        self.assertEqual(parsed.tokens_used, 15)
        self.assertFalse(parsed.quota_exhausted)

        quota_lines = [
            json.dumps({"type": "error", "error": {
                "type": "provider.free-limit", "status": 429,
                "message": "Free usage limit reached",
            }, "retryAfterMs": 3776000}),
        ]
        parsed_quota = ofb.parse_opencode_jsonl("\n".join(quota_lines))
        self.assertTrue(parsed_quota.quota_exhausted)
        self.assertEqual(parsed_quota.retry_after_ms, 3776000)
        self.assertIn("Free usage limit reached", parsed_quota.error_message)

    def test_cli_jsonl_transport_parses_events_without_fallback(self):
        """Le transport CLI optionnel lit le JSONL et ne change jamais de modele."""
        events = "\n".join([
            json.dumps({"type": "text", "part": {"type": "text",
                                                 "text": '{"shoes": []}'}}),
            json.dumps({"type": "step_finish", "part": {"cost": 0.0, "tokens": {
                "input": 10, "output": 2, "reasoning": 0,
                "cache": {"read": 0, "write": 0}}}}),
        ])

        class FakeCompleted:
            returncode = 0
            stdout = events
            stderr = ""

        import subprocess
        orig_run = subprocess.run
        orig_cli = ofb.find_opencode_cli
        subprocess.run = lambda *a, **kw: FakeCompleted()
        ofb.find_opencode_cli = lambda: "opencode-cli.exe"
        try:
            result = ofb.call_opencode_free(
                "opencode/hy4-flash-free", "Prompt",
                self.images_dir / "synthetic_page_1.jpg",
                transport="cli-jsonl",
            )
        finally:
            subprocess.run = orig_run
            ofb.find_opencode_cli = orig_cli
        self.assertTrue(result["success"])
        self.assertEqual(result["data"]["choices"][0]["message"]["content"],
                         '{"shoes": []}')

    def test_quota_429_stops_immediately_no_retry_no_failure_record(self):
        """Quota epuise : 1 seul appel, pas d'echec permanent, reprise enregistree."""
        fake = FakeBackend(responses=json.dumps({"shoes": []}), quota_on_call=2)
        m.call_backend = fake
        self.analyzer = m.CatalogAnalyzer(self._config())
        with contextlib.redirect_stdout(io.StringIO()):
            summary = self.analyzer.run(None)

        self.assertEqual(fake.calls, 2, "aucun nouvel essai apres quota")
        for rec in fake.recorded:
            self.assertEqual(rec["model"], "opencode/hy4-flash-free")
        self.assertTrue(summary["stopped_by_quota"])
        self.assertEqual(summary["quota_blocked_image"], "synthetic_page_2.jpg_p2")
        self.assertEqual(self.analyzer.checkpoint["processed_images"],
                         ["synthetic_page_1.jpg_p1"])
        self.assertEqual(self.analyzer.checkpoint["failed_images"], [])
        self.assertEqual(self.analyzer.checkpoint["quota_blocked_image"],
                         "synthetic_page_2.jpg_p2")
        with open(self.out_dir / "identifications.json", encoding="utf-8") as f:
            data = json.load(f)
        self.assertTrue(data["stopped_by_quota"])
        self.assertEqual(data["quota_retry_after_ms"], 3776000)
        self.assertEqual(data["total_images_processed"], 1)

    def test_resume_after_quota_interruption_and_deduplication(self):
        """Reprise exacte a la page bloquee, sans retraiter ni dupliquer."""
        fake1 = FakeBackend(responses=json.dumps({"shoes": []}), quota_on_call=2)
        m.call_backend = fake1
        self.analyzer = m.CatalogAnalyzer(self._config())
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)
        self.analyzer.close()
        self.analyzer = None

        fake2 = FakeBackend(responses=json.dumps({"shoes": []}))
        m.call_backend = fake2
        self.analyzer = m.CatalogAnalyzer(self._config())
        self.assertEqual(len(self.analyzer.get_images_to_process()), 4)
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)

        self.assertEqual(fake2.calls, 4)
        self.assertEqual(
            [Path(rec["image_path"]).name for rec in fake2.recorded],
            [f"synthetic_page_{i}.jpg" for i in range(2, 6)],
        )
        cp = self.analyzer.checkpoint
        self.assertEqual(len(cp["processed_images"]), 5)
        self.assertEqual(len(set(cp["processed_images"])), 5)
        self.assertEqual(cp["failed_images"], [])
        self.assertEqual(self.analyzer.get_images_to_process(), [])

    def test_json_business_validation_and_free_cost(self):
        """Validation du JSON metier et cout nul même sans champ cost."""
        valid = json.dumps({"shoes": [{
            "bbox": [0.2, 0.2, 0.8, 0.8],
            "visual_observation": "Basket visible",
            "brand_clues": [],
            "proposed_brand": None,
            "verification_status": "non identifié",
        }]})
        fake = FakeBackend(responses=valid, cost_usd=None)
        m.call_backend = fake
        self.analyzer = m.CatalogAnalyzer(self._config())
        entry = m.read_index(str(self.images_dir))[0]
        ok = self.analyzer.process_image(entry, None)
        self.assertTrue(ok.api_success)
        self.assertEqual(len(ok.shoes), 1)
        self.assertEqual(ok.shoes[0].product_type, "Chaussures")
        self.assertEqual(ok.shoes[0].product_name, "Chaussures")
        self.assertEqual(ok.shoes[0].gender, "Inconnu")
        self.assertEqual(ok.shoes[0].identification_status, "non identifié")
        self.assertEqual(ok.cost_estimate_usd, 0.0)

        m.call_backend = FakeBackend(responses="NOT_JSON", cost_usd=None)
        bad = self.analyzer.process_image(entry, None)
        self.assertFalse(bad.api_success)
        self.assertIn("Erreur parsing", bad.error_message)
        self.assertEqual(bad.cost_estimate_usd, 0.0)

    def test_dry_run_files_are_byte_identical_after_real_run(self):
        """Les fichiers dry-run existants sont preserves octet par octet."""
        self.analyzer = m.CatalogAnalyzer(
            self._config(dry_run=True, test_mode=True, test_limit=3)
        )
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)
        self.analyzer.close()
        self.analyzer = None

        dry_names = ("checkpoint_dry_run.json", "identifications_dry_run.json",
                     "identifications_dry_run.csv", "rapport_global_dry_run.md",
                     "errors_dry_run.log")
        before = {n: (self.out_dir / n).read_bytes() for n in dry_names}

        m.call_backend = FakeBackend(responses=json.dumps({"shoes": []}))
        self.analyzer = m.CatalogAnalyzer(
            self._config(dry_run=False, test_mode=True, test_limit=3)
        )
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)

        for name, content in before.items():
            self.assertEqual((self.out_dir / name).read_bytes(), content,
                             f"{name} ne doit jamais etre modifie par une analyse reelle")
        real_json = (self.out_dir / "identifications.json").read_text(encoding="utf-8")
        self.assertNotIn("Description simulee", real_json)
        self.assertNotIn("SIMULATION", real_json)

    def test_no_personal_api_key_and_no_other_model_in_source(self):
        """Aucune cle personnelle ni modele de repli dans les sources."""
        script_src = SCRIPT.read_text(encoding="utf-8")
        backend_src = BACKEND_SCRIPT.read_text(encoding="utf-8")
        lowered_script = script_src.lower()
        lowered_backend = backend_src.lower()
        for forbidden in ("deepseek_api_key", "opencode_api_key",
                          "opencode_zen_api_key", "deepseek-v4.1-flash-free",
                          "deepseek-flash"):
            self.assertNotIn(forbidden, lowered_script)
            self.assertNotIn(forbidden, lowered_backend)
        self.assertNotIn("_API_KEY", backend_src)
        self.assertIn("opencode/hy4-flash-free", script_src)
        self.assertIn("opencode/hy4-flash-free", backend_src)
        self.assertIn("data:image/jpeg;base64,", backend_src)


class CommercialIdentificationTests(unittest.TestCase):
    """Identification commerciale, genre independant et champs de recherche."""

    def setUp(self):
        self._orig_backend = m.call_backend
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 2
        )
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def process_payload(self, payload: dict):
        m.call_backend = FakeBackend(
            responses=json.dumps({"shoes": [payload]}, ensure_ascii=False)
        )
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        test_mode=True, test_limit=1)
        )
        entry = m.read_index(str(self.images_dir))[0]
        return self.analyzer.process_image(entry, None)

    def test_jordan4_recognizable_keeps_commercial_name(self):
        """Une Jordan 4 reconnaissable reste 'Jordan 4', pas 'basket montante'."""
        result = self.process_payload({
            "product_name": "Jordan 4 pour homme",
            "supplier_reference": "BT-B2",
            "product_type": "baskets",
            "brand": "Jordan",
            "model": "Jordan 4",
            "gender": "Homme",
            "identification_confidence": 0.95,
            "identification_status": "identifié",
            "brand_clues": ["logo Jumpman", "silhouette Jordan 4"],
            "visual_observation": "Basket montante blanche et noire",
            "verification_status": "identifié",
            "commercial_confirmation": "https://faux.example/jordan4",
            "justification": "Logo et silhouette caracteristiques",
        })
        self.assertTrue(result.api_success)
        shoe = result.shoes[0]
        self.assertEqual(shoe.product_name, "Jordan 4")
        self.assertEqual(shoe.brand, "Jordan")
        self.assertEqual(shoe.model, "Jordan 4")
        self.assertEqual(shoe.product_type, "Sneakers")
        self.assertEqual(shoe.gender, "Homme")
        self.assertEqual(shoe.identification_confidence, 0.95)
        self.assertEqual(shoe.identification_status, "identifié")
        self.assertNotIn("basket montante", shoe.product_name.lower())
        # La confirmation commerciale reste interdite a ce stade.
        self.assertIsNone(shoe.commercial_confirmation)
        self.assertEqual(shoe.verification_status, m.ShoeStatus.PROBABLE)

    def test_exact_commercial_names_for_known_models(self):
        cases = [
            ("Nike", "Air Force 1", "Nike Air Force 1"),
            ("Adidas", "Samba", "Adidas Samba"),
            ("Jordan", "4", "Jordan 4"),
        ]
        for brand, model, expected in cases:
            with self.subTest(brand=brand, model=model):
                result = self.process_payload({
                    "brand": brand, "model": model,
                    "product_type": "Sneakers",
                    "identification_status": "identifié",
                    "identification_confidence": 0.9,
                })
                shoe = result.shoes[0]
                self.assertEqual(shoe.product_name, expected)
                self.assertEqual(shoe.brand, brand)
                self.assertEqual(shoe.model, model)

    def test_generic_name_when_model_unknown(self):
        """Sans modele identifiable, le nom est celui du type generique."""
        result = self.process_payload({
            "product_name": "Sandales pour femme",
            "product_type": "sandales",
            "brand": None,
            "model": None,
            "gender": "Femme",
            "identification_status": "identifié",
            "visual_evidence": ["Logo Jumpman visible", "Panneau latéral distinctif"],
        })
        shoe = result.shoes[0]
        self.assertEqual(shoe.product_name, "Sandales")
        self.assertEqual(shoe.product_type, "Sandales")
        self.assertIsNone(shoe.brand)
        self.assertIsNone(shoe.model)
        self.assertEqual(shoe.gender, "Femme")
        self.assertEqual(shoe.identification_status, "non identifié")
        self.assertEqual(shoe.verification_status, m.ShoeStatus.NOT_IDENTIFIED)

    def test_partial_identification(self):
        result = self.process_payload({
            "product_type": "Sneakers",
            "brand": "Nike",
            "model": None,
            "identification_status": "identifié",
        })
        shoe = result.shoes[0]
        self.assertEqual(shoe.product_name, "Sneakers")
        self.assertEqual(shoe.brand, "Nike")
        self.assertIsNone(shoe.model)
        self.assertEqual(shoe.identification_status, "identification partielle")

    def test_gender_is_independent_and_never_appended_to_name(self):
        for gender in ("Homme", "Femme", "Mixte", "Inconnu", None,
                       "supposé femme d'après la couleur"):
            with self.subTest(gender=gender):
                result = self.process_payload({
                    "product_name": "Adidas Samba pour femme",
                    "product_type": "Sneakers",
                    "brand": "Adidas",
                    "model": "Samba",
                    "gender": gender,
                })
                shoe = result.shoes[0]
                self.assertEqual(shoe.product_name, "Adidas Samba")
                self.assertNotIn("femme", shoe.product_name.lower())
                self.assertEqual(shoe.brand, "Adidas")
                self.assertEqual(shoe.model, "Samba")
                expected_gender = m.normalize_gender(gender)
                self.assertEqual(shoe.gender, expected_gender)

    def test_csv_and_json_exports_expose_search_fields(self):
        result = self.process_payload({
            "product_name": "Jordan 4 pour homme",
            "supplier_reference": "BT-B2",
            "visual_evidence": ["Logo Jumpman visible", "Panneau latéral distinctif"],
            "product_type": "baskets",
            "brand": "Jordan",
            "model": "Jordan 4",
            "gender": "Homme",
            "identification_confidence": 0.92,
            "identification_status": "identifié",
        })
        key = "synthetic_page_1.jpg_p1"
        self.analyzer.checkpoint["processed_images"].append(key)
        self.analyzer.checkpoint["results"][key] = m.page_result_to_dict(result)
        exported = self.analyzer._export_results()

        with open(exported["csv_path"], encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(rows), 1)
        row = rows[0]
        for field in ("product_name", "product_type", "brand", "model",
                      "gender", "identification_confidence",
                      "identification_status", "supplier_reference",
                      "visual_evidence"):
            self.assertIn(field, row)
        self.assertEqual(row["supplier_reference"], "BT-B2")
        self.assertEqual(
            row["visual_evidence"],
            "Logo Jumpman visible; Panneau latéral distinctif",
        )
        self.assertEqual(row["product_name"], "Jordan 4")
        self.assertEqual(row["product_type"], "Sneakers")
        self.assertEqual(row["brand"], "Jordan")
        self.assertEqual(row["model"], "Jordan 4")
        self.assertEqual(row["gender"], "Homme")
        self.assertEqual(row["identification_confidence"], "0.92")
        self.assertEqual(row["identification_status"], "identifié")

        with open(exported["json_path"], encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["shoes"][0]["product_name"], "Jordan 4")
        self.assertEqual(data["shoes"][0]["identification_status"], "identifié")
        self.assertEqual(data["shoes"][0]["supplier_reference"], "BT-B2")
        self.assertEqual(
            data["shoes"][0]["visual_evidence"],
            ["Logo Jumpman visible", "Panneau latéral distinctif"],
        )

    def test_status_never_overclaims_without_visual_evidence(self):
        unknown = self.process_payload({
            "identification_status": "identifié",
            "brand": None, "model": None, "product_type": "Mocassins",
        }).shoes[0]
        self.assertEqual(unknown.product_name, "Mocassins")
        self.assertEqual(unknown.identification_status, "non identifié")

        partial = self.process_payload({
            "identification_status": "identifié",
            "brand": "Nike", "model": None, "product_type": "Sneakers",
        }).shoes[0]
        self.assertEqual(partial.identification_status, "identification partielle")

    def test_visual_prompt_prioritizes_commercial_identification(self):
        prompt = m.VISION_PROMPT
        for token in ("product_name", "product_type", "brand", "model",
                      "gender", "identification_confidence",
                      "identification_status", "Jordan 4",
                      "Nike Air Force 1", "Adidas Samba",
                      "supplier_reference", "visual_evidence",
                      "Ne remplace JAMAIS", "N'invente JAMAIS",
                      "Independant du genre", "Ne devine PAS le genre",
                      "commercial_confirmation"):
            with self.subTest(token=token):
                self.assertIn(token, prompt)

    def test_dry_run_search_fields_remain_separate_from_real_results(self):
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        dry_run=True, test_mode=True, test_limit=2)
        )
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)
        self.analyzer.close()
        self.analyzer = None
        dry_csv = (self.out_dir / "identifications_dry_run.csv").read_bytes()

        m.call_backend = FakeBackend(responses=json.dumps({
            "shoes": [{"product_name": "Jordan 4", "brand": "Jordan",
                       "model": "Jordan 4", "product_type": "Sneakers",
                       "gender": "Homme", "identification_status": "identifié"}]
        }, ensure_ascii=False))
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        dry_run=False, test_mode=True, test_limit=1)
        )
        with contextlib.redirect_stdout(io.StringIO()):
            self.analyzer.run(None)
        self.assertEqual(
            (self.out_dir / "identifications_dry_run.csv").read_bytes(),
            dry_csv,
        )
        with open(self.out_dir / "identifications_dry_run.csv",
                  encoding="utf-8", newline="") as f:
            dry_rows = list(csv.DictReader(f))
        self.assertEqual(dry_rows[0]["product_name"], "Sneakers")
        self.assertEqual(dry_rows[0]["identification_status"], "non identifié")
        with open(self.out_dir / "identifications.csv",
                  encoding="utf-8", newline="") as f:
            real_rows = list(csv.DictReader(f))
        self.assertEqual(real_rows[0]["product_name"], "Jordan 4")
        self.assertEqual(real_rows[0]["identification_status"], "identifié")


class ResponseRecoveryTests(unittest.TestCase):
    """Recuperation, journalisation securisee et parsing tolerant des reponses."""

    def setUp(self):
        self._orig_backend = m.call_backend
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 1
        )
        self.analyzer = None

    def tearDown(self):
        m.call_backend = self._orig_backend
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def process_content(self, content, **fake_kwargs):
        m.call_backend = FakeBackend(responses=content, **fake_kwargs)
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir)
        )
        entry = m.read_index(str(self.images_dir))[0]
        return self.analyzer.process_image(entry, None)

    def test_parse_json_direct(self):
        payload = {"shoes": [{"product_name": "Jordan 4"}]}
        self.assertEqual(m.parse_model_json(json.dumps(payload)), payload)

    def test_parse_json_markdown_fence(self):
        fenced = '```json\n{"shoes": [{"product_name": "Jordan 4"}]}\n```'
        self.assertEqual(
            m.parse_model_json(fenced),
            {"shoes": [{"product_name": "Jordan 4"}]},
        )

    def test_parse_json_with_surrounding_text(self):
        raw = (
            "Voici l'identification du catalogue :\n"
            '{"shoes": [{"product_name": "Adidas Samba", "brand": "Adidas", '
            '"model": "Samba"}]}\n'
            "Fin de l'analyse."
        )
        result = self.process_content(raw)
        self.assertTrue(result.api_success)
        self.assertEqual(result.shoes[0].product_name, "Adidas Samba")
        self.assertEqual(result.shoes[0].identification_status, "identifié")
        # Validation metier stricte : aucun champ invente.
        self.assertEqual(result.shoes[0].gender, "Inconnu")

    def test_empty_response_fails_with_diagnostic(self):
        with self.assertRaises(ValueError) as ctx:
            m.parse_model_json("")
        self.assertIn("Reponse vide", str(ctx.exception))
        result = self.process_content(
            "", generation_meta={"generate_http_status": 200, "text_len": 0},
            raw_text_excerpt="",
        )
        self.assertFalse(result.api_success)
        self.assertIn("Reponse vide", result.error_message)
        self.assertIn("statut HTTP: 200", result.error_message)
        self.assertIn("longueur texte: 0", result.error_message)

    def test_malformed_response_fails_without_inventing_data(self):
        with self.assertRaises(ValueError) as ctx:
            m.parse_model_json("réponse sans JSON valide { cassé")
        self.assertIn("Aucun JSON valide", str(ctx.exception))
        result = self.process_content("réponse sans JSON valide { cassé")
        self.assertFalse(result.api_success)
        self.assertEqual(result.shoes, [])
        self.assertIn("Erreur parsing", result.error_message)

    def test_http_error_is_logged_without_secrets(self):
        body = json.dumps({
            "error": {"type": "FreeUsageLimitError",
                      "message": "Free usage limit reached"},
            "retryAfterMs": 3776000,
            "password": "super-secret-value",
        }).encode("utf-8")

        def fake_urlopen(*a, **kw):
            raise urllib.error.HTTPError(
                "http://127.0.0.1:28894/api/session", 429,
                "Too Many Requests", {}, io.BytesIO(body),
            )

        orig = ofb.urllib.request.urlopen
        ofb.urllib.request.urlopen = fake_urlopen
        try:
            with self.assertRaises(ofb.OpenCodeQuotaError):
                ofb.call_opencode_free(
                    "opencode/hy4-flash-free", "Prompt",
                    self.images_dir / "synthetic_page_1.jpg",
                    log_dir=str(self.out_dir),
                )
        finally:
            ofb.urllib.request.urlopen = orig
        log = (self.out_dir / ofb.RAW_RESPONSE_LOG).read_text(encoding="utf-8")
        self.assertIn('"http_status": 429', log)
        self.assertNotIn("super-secret-value", log)
        self.assertNotIn("data:image/jpeg;base64", log)

    def test_incomplete_generation_events_are_logged(self):
        calls = []

        def fake_request_json(url, username, password, payload=None,
                              method="GET", timeout=ofb.DEFAULT_TIMEOUT_SECONDS,
                              meta=None):
            calls.append((url, method))
            if meta is not None:
                meta["http_status"] = 200
            if url.endswith("/api/session"):
                return {"data": {"id": "ses_offline_incomplete"}}
            # Payload de generation incomplet : aucune cle "text".
            return {"data": {"tokens": {"input": 10}}}

        orig = ofb._request_json
        ofb._request_json = fake_request_json
        try:
            result = ofb.call_opencode_free(
                "opencode/hy4-flash-free", "Prompt",
                self.images_dir / "synthetic_page_1.jpg",
                log_dir=str(self.out_dir),
            )
        finally:
            ofb._request_json = orig
        self.assertEqual(result["http_status"], 200)
        self.assertEqual(result["generation_meta"]["text_len"], 0)
        self.assertEqual(result["generation_meta"]["data_keys"], ["tokens"])
        self.assertEqual(result["data"]["choices"][0]["message"]["content"], "")
        log_lines = (self.out_dir / ofb.RAW_RESPONSE_LOG).read_text(
            encoding="utf-8"
        ).strip().splitlines()
        logged = json.loads(log_lines[-1])
        self.assertEqual(logged["http_status"], 200)
        self.assertEqual(logged["raw_text_len"], 0)
        self.assertEqual(logged["meta"]["text_len"], 0)

    def test_raw_log_never_contains_base64_or_credentials(self):
        secret_b64 = base64.b64encode(b"\xff\xd8\xff" + b"A" * 200).decode("ascii")
        raw = (
            "data:image/jpeg;base64," + secret_b64 + "\n"
            "Authorization: Bearer abc123def456\n"
            "api_key=sk-super-secret-999\n"
            + ("Q" * 120) + "\n"
            "Voici le JSON : {\"shoes\": []}"
        )
        sanitized = ofb.sanitize_model_text(raw)
        self.assertNotIn(secret_b64, sanitized)
        self.assertNotIn("abc123def456", sanitized)
        self.assertNotIn("sk-super-secret-999", sanitized)
        self.assertNotIn("Q" * 120, sanitized)
        self.assertIn("[IMAGE_BASE64_REDACTED]", sanitized)
        self.assertIn("[REDACTED]", sanitized)

        ofb.log_generation_diagnostic(
            str(self.out_dir), raw, 200,
            {"text_len": len(raw), "password": "hidden", "sessionID": "ses_x"},
        )
        log = (self.out_dir / ofb.RAW_RESPONSE_LOG).read_text(encoding="utf-8")
        self.assertNotIn(secret_b64, log)
        self.assertNotIn("hidden", log)
        self.assertNotIn("ses_x", log)
        self.assertNotIn("password", log)
        self.assertIn('"http_status": 200', log)

    def test_tolerant_parsing_keeps_strict_business_validation(self):
        fenced = (
            "Analyse terminee.\n```json\n"
            '{"shoes": [{"product_name": "Jordan 4", "brand": "Jordan", '
            '"model": "Jordan 4", "product_type": "baskets", '
            '"gender": "Homme", "identification_status": "identifié"}]}\n```\n'
            "Fin."
        )
        result = self.process_content(fenced)
        self.assertTrue(result.api_success)
        self.assertEqual(len(result.shoes), 1)
        self.assertEqual(result.shoes[0].product_name, "Jordan 4")
        self.assertEqual(result.shoes[0].product_type, "Sneakers")
        self.assertEqual(result.shoes[0].verification_status,
                         m.ShoeStatus.NOT_IDENTIFIED)
        self.assertIsNone(result.shoes[0].commercial_confirmation)

        # Un JSON valide mais sans liste 'shoes' reste refuse (aucune invention).
        bad = self.process_content('{"autre": 1}')
        self.assertFalse(bad.api_success)
        self.assertIn("Format JSON inattendu", bad.error_message)


if __name__ == "__main__":
    unittest.main(verbosity=2)
