#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tests unitaires hors ligne pour scripts/analyze_shoes_catalog.py.

Aucun appel API, aucune clé, aucun coût, aucune image de catalogue réelle.
Les appels réseau sont remplacés par des doubles deterministes.
"""

import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "analyze_shoes_catalog.py"

spec = importlib.util.spec_from_file_location("analyze_shoes_catalog", SCRIPT)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def make_synthetic_dataset(tmp: Path, count: int = 5) -> tuple:
    """Crée des fichiers JPG synthétiques (pas des images de catalogue)."""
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


class FakeApi:
    """Double de call_openrouter_api : aucun réseau."""

    def __init__(self, responses=None, cost_usd=0.0004, events=None):
        self.responses = responses
        self.cost_usd = cost_usd
        self.calls = 0
        self.events = events if events is not None else []

    def __call__(self, api_key, model, messages, max_tokens=4000,
                 max_retries=3, retry_delay=2.0):
        self.calls += 1
        self.events.append("api_call")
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
        }


class CommercialConfirmationTests(unittest.TestCase):
    def setUp(self):
        self._orig_api = m.call_openrouter_api
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(Path(self.tmp.name), 1)
        self.analyzer = None

    def tearDown(self):
        m.call_openrouter_api = self._orig_api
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
                "justification": "Fausse confirmation commerciale injectée par le modèle.",
                "commercial_confirmation": "https://faux-site-commercial.example/nike-af1",
            }]
        })
        m.call_openrouter_api = FakeApi(responses=forged)
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir)
        )
        entry = m.read_index(str(self.images_dir))[0]
        result = self.analyzer.process_image(entry, "fake-key-never-sent")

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

        # Vérification des exports (checkpoint + CSV/JSON)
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
        self._orig_api = m.call_openrouter_api
        self._orig_conservative = m.conservative_call_cost
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(Path(self.tmp.name), 5)
        self.analyzer = None

    def tearDown(self):
        m.call_openrouter_api = self._orig_api
        m.conservative_call_cost = self._orig_conservative
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def test_budget_checked_before_each_new_call(self):
        """Le budget est vérifié avant CHAQUE nouvel appel API."""
        events = []
        fake = FakeApi(
            responses=json.dumps({"shoes": []}), cost_usd=0.0004, events=events
        )
        m.call_openrouter_api = fake

        def traced_conservative(model, inp, out, api_cost):
            events.append("budget_check")
            return self._orig_conservative(model, inp, out, api_cost)

        m.conservative_call_cost = traced_conservative
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        max_cost_usd=10.0, safety_margin=0.20)
        )
        # dry_run est False -> les appels API sont simulés par FakeApi
        self.analyzer.run("fake-key-never-sent")

        checks = events.count("budget_check")
        calls = events.count("api_call")
        self.assertGreater(calls, 0)
        self.assertGreaterEqual(checks, calls,
                                "un contrôle budget doit précéder chaque appel")
        self.assertEqual(events[0], "budget_check",
                         "le premier evenement doit etre un controle budget")
        # Chaque appel doit être immédiatement précédé d'un contrôle budget
        for idx, ev in enumerate(events):
            if ev == "api_call":
                self.assertEqual(events[idx - 1], "budget_check")

    def test_processing_stops_when_budget_insufficient(self):
        """Le traitement s'arrête dès que le budget disponible est insuffisant."""
        fake = FakeApi(responses=json.dumps({"shoes": []}), cost_usd=0.0004)
        m.call_openrouter_api = fake
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        max_cost_usd=0.0014, safety_margin=0.0)
        )
        # Estimation initiale 5 images = 0.001312 < 0.0014 -> demarrage autorise.
        # Cout reel 0.0004 par appel : 3 appels (0.0012), 4eme bloque
        # car 0.0012 + 0.000262 > 0.0014.
        self.analyzer.run("fake-key-never-sent")
        self.assertLess(fake.calls, 5, "doit s'arreter avant la fin des 5 images")
        self.assertGreater(fake.calls, 0)
        self.assertLessEqual(self.analyzer.total_cost_usd,
                             self.analyzer.effective_cap)

    def test_stop_immediately_when_cumulative_cost_reaches_cap(self):
        """Aucun appel si le cumul depasse deja le plafond effectif."""
        fake = FakeApi(responses=json.dumps({"shoes": []}), cost_usd=0.0004)
        m.call_openrouter_api = fake
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        max_cost_usd=0.01, safety_margin=0.20)
        )
        self.analyzer.total_cost_usd = self.analyzer.effective_cap
        self.analyzer.checkpoint["total_cost_usd"] = self.analyzer.total_cost_usd
        self.analyzer.run("fake-key-never-sent")
        self.assertEqual(fake.calls, 0)

    def test_conservative_cost_when_api_cost_unknown(self):
        """Sans usage.cost, une estimation conservatrice est retenue."""
        fake = FakeApi(responses=json.dumps({"shoes": []}), cost_usd=None)
        m.call_openrouter_api = fake
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir)
        )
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

        orig_api = m.call_openrouter_api
        fake = FakeApi(responses=json.dumps({"shoes": []}), cost_usd=0.0004)
        m.call_openrouter_api = fake
        try:
            real = m.CatalogAnalyzer(
                make_config(self.images_dir, self.out_dir,
                            dry_run=False, test_mode=True, test_limit=5)
            )
            self.analyzer = real
            self.assertEqual(len(real.get_images_to_process()), 5,
                             "les 5 pages doivent rester a traiter en mode reel")
            real.run("fake-key-never-sent")
            self.assertEqual(fake.calls, 5)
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
            m.call_openrouter_api = orig_api


class ParseFailureBillingTests(unittest.TestCase):
    def setUp(self):
        self._orig_api = m.call_openrouter_api
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 3
        )
        self.analyzer = None

    def tearDown(self):
        m.call_openrouter_api = self._orig_api
        if self.analyzer:
            self.analyzer.close()
        self.tmp.cleanup()

    def test_billable_api_call_counted_even_when_parsing_fails(self):
        """Un appel API réussi mais au JSON invalide reste comptabilisé."""
        m.call_openrouter_api = FakeApi(responses="{json invalide", cost_usd=0.0004)
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir, dry_run=False)
        )
        entry = m.read_index(str(self.images_dir))[0]
        result = self.analyzer.process_image(entry, "fake-key-never-sent")

        self.assertFalse(result.api_success)
        self.assertIn("Erreur parsing", result.error_message)
        self.assertEqual(result.cost_estimate_usd, 0.0004)
        self.assertEqual(result.tokens_used, 1000)

    def test_failed_parses_still_update_cumulative_cost_and_stop_at_cap(self):
        """Le cumul inclut les échecs de parsing et déclenche l'arrêt au plafond."""
        m.call_openrouter_api = FakeApi(responses="NOT_JSON", cost_usd=0.0004)
        self.analyzer = m.CatalogAnalyzer(
            make_config(self.images_dir, self.out_dir,
                        dry_run=False, max_cost_usd=0.001, safety_margin=0.0)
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
        self._orig_api = m.call_openrouter_api
        self._orig_argv = sys.argv
        self._orig_key = os.environ.pop("OPENROUTER_API_KEY", None)
        self.tmp = tempfile.TemporaryDirectory()
        self.images_dir, self.out_dir = make_synthetic_dataset(
            Path(self.tmp.name), 3
        )

    def tearDown(self):
        m.call_openrouter_api = self._orig_api
        sys.argv = self._orig_argv
        if self._orig_key is not None:
            os.environ["OPENROUTER_API_KEY"] = self._orig_key
        self.tmp.cleanup()

    def test_default_mode_triggers_no_api_call(self):
        """Sans --live, main() ne declenche aucun appel API et aucun cout."""
        def forbidden_fail(*a, **kw):
            raise AssertionError("call_openrouter_api ne doit jamais etre appele")
        m.call_openrouter_api = forbidden_fail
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
        """L'aide ne presente pas --dry-run et explique le mode par defaut."""
        sys.argv = ["analyze_shoes_catalog.py", "--help"]
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            with self.assertRaises(SystemExit) as ctx:
                m.main()
        self.assertEqual(ctx.exception.code, 0)
        help_text = buf.getvalue()
        self.assertNotIn("--dry-run", help_text)
        self.assertIn("--live", help_text)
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
        self.assertNotIn("sk-", src)
        self.assertNotIn("sb_secret_", src)
        self.assertIn('os.environ.get("OPENROUTER_API_KEY")', src)
        self.assertNotIn("print(api_key", src)

    def test_index_and_bbox(self):
        self.assertEqual(m.normalize_bbox([10, 20, 90, 80]), [0.1, 0.2, 0.9, 0.8])
        self.assertEqual(m.normalize_bbox([-1, -0.5, 2, 1.5]), [0.0, 0.0, 1.0, 1.0])
        self.assertEqual(m.normalize_bbox(["a", "b"]), [0.0, 0.0, 1.0, 1.0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
