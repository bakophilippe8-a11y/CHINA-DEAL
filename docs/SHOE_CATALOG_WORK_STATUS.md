# CHINA DEAL — état des travaux sur le catalogue chaussures

## Résumé vérifié

- Branche distante de référence : `audit/analyze-shoes-catalog`, commit `2bb1e7112ab3d474833d2ac0e4231daf63c72662`.
- Les scripts distants ont été lus depuis GitHub et copiés sans modification dans ce dossier de travail isolé pour exécuter les tests. Ce dossier n’est pas un clone Git ni une branche récupérée.
- Les 496 entrées de `index.txt` ont chacune un JPG présent. Aucun doublon binaire exact n’a été trouvé par SHA-256.
- Aucune analyse automatique de ces pages n’a été effectuée. Une seule page a été revue manuellement : `Big size shoes_page_1.jpg`. Cinq références distinctes (BT-B2 à BT-B6) sont enregistrées avec un type générique seulement. Aucune marque ni aucun modèle n’a été confirmé.

## Fichiers produits ici

- `reports/shoe_catalog/inventory/image_inventory.csv` et `.json` : inventaire des pages, catalogue source, numéro de page, présence, taille, SHA-256 et doublons exacts.
- `reports/shoe_catalog/inventory/inventory_report.md` : décompte de l’inventaire. Toutes les pages restent explicitement en attente d’analyse automatique.
- `reports/shoe_catalog/manual_pilot.csv` et `.json` : cinq observations manuelles associées aux références BT-B2 à BT-B6.
- `reports/shoe_catalog/model_evaluation.csv` et `.json` : comparaison des candidats de vision, résultats réels Moondream et compteurs d’usage.
- `reports/shoe_catalog/cloudflare_pilot/cloudflare_diagnostics.jsonl` : réponses brutes Cloudflare expurgées, sans jeton ni image base64.

Le pilote ne présente pas les prix ou tailles imprimés comme une disponibilité réelle. Les marques, modèles et confirmations commerciales restent `null`.

## Changements locaux isolés

Dans `scripts/analyze_shoes_catalog.py`, le schéma d’export conserve maintenant `supplier_reference` et `visual_evidence` séparément. La référence fournisseur n’est jamais construite à partir du nom d’image. Elle reste vide si elle n’est pas renvoyée après lecture de la page. Les preuves visuelles sont exportées comme liste JSON et comme texte séparé par des points-virgules dans le CSV.

`scripts/prepare_shoe_catalog_inventory.py` prépare un inventaire sans appel de modèle; il vérifie les entrées, les fichiers manquants et les doublons binaires exacts. Il ne crée pas de données produit et ne marque aucune image comme analysée.

Ces changements ont été préparés hors des copies locales existantes. La publication de ce travail se fait sur une branche dédiée partant du commit d’analyse; les copies locales et leurs modifications restent intactes.

## Recherche de reconnaissance visuelle

### Diagnostic Moondream 3.1

- L’image pilote est un JPEG RGB de **1191 × 1684 px**. Elle a été envoyée comme Data URI JPEG au bon endpoint Cloudflare; le modèle l’a accepté. Le format n’explique donc pas les fausses affirmations.
- Le retour a été correctement corrigé : les textes résident dans `result.result.answer` / `result.result.caption`, les Neurons dans `result.usage`. Le backend consigne aussi les sorties vides, erreurs de format, erreurs de génération et réponses interrompues.
- Sur la page complète, il y a plusieurs références et de petites vignettes. La taille/cadrage des vignettes peut nuire à la lecture des logos. Le bénéfice d’un recadrage n’a pas été testé; aucune conclusion ne lui est attribuée.
- Trois essais sur cette même image : `caption` (54,9545 Neurons) extrapole BT-B7 à BT-B10, hors zone visible; `query` au prompt long (191,6182 Neurons) répète BT-B2 et prétend voir un logo Nike; `query` avec consigne plus courte et abstention (96,6273 Neurons) répète des objets génériques. Les trois réponses finissent par `length`; les deux réponses query sont coupées à leur plafond de sortie (1536 puis 768 tokens).
- Les durées observées sont 9,6 à 20,2 secondes, sous le délai client de 90 secondes : le timeout n’est pas la cause. Le prompt long aggrave la taille de sortie, mais un prompt raccourci n’a pas corrigé la répétition ni les marques non fondées. Le parseur est corrigé; les limites de génération et le comportement visuel du modèle demeurent.
- Conclusion opérationnelle, limitée à ce petit pilote : **Moondream est rejeté pour les identifications commerciales automatiques sans contrôle humain**. Il a reçu une seule image distincte; **0 image** n’a produit un résultat automatique accepté. Le pilote manuel existant n’est pas remplacé.

### Modèles étudiés

- **Moondream 3.1** : seul candidat testé sur les images; résultats rejetés ci-dessus.
- **Llama 3.2 11B Vision** : présent dans le compte, schéma accessible en lecture, vision documentée et sortie générale. Tarif documenté : 0,0485 $ / million de tokens en entrée, 0,676 $ / million en sortie. Cloudflare exige une acceptation initiale de la licence Meta; aucune inférence n’a été lancée.
- **Mistral Small 3.1 24B** : présent, schéma accessible et paramètre `guided_json` documenté. Vision documentée; tarif 0,351 $ / million de tokens en entrée et 0,555 $ / million en sortie. C’est le prochain candidat à évaluer sur le papier, pas un modèle validé.
- **Qwen 3.8 27B** : présent, schéma accessible, vision et batch documentés; tarif 0,45 $ / million de tokens en entrée et 3,20 $ / million en sortie. Non testé et plus coûteux en sortie selon le tarif public.
- **PaddleOCR PP-OCRv5/v6** : candidat local pertinent pour lire les références fournisseur imprimées; ce n’est pas un système d’identification de chaussures. Aucun module/exécutable PaddleOCR n’est installé.
- **Qwen2.5-VL local** : candidat VLM ouvert, mais aucun runtime local prêt n’a été trouvé (Torch, Transformers, Ollama, llama.cpp et GPU absents). Aucun modèle local n’a été chargé.

Ces candidats ont été comparés via le catalogue et les schémas, pas par leurs sorties sur le catalogue. Le fichier `model_evaluation.csv/json` distingue explicitement test réel et simple étude documentaire.

### Quotas et coût

- La tarification Cloudflare publiée indique **10 000 Neurons par jour**. Au-delà, les requêtes échouent sur Workers Free; sur Workers Paid, le dépassement est facturé **0,011 $ par 1 000 Neurons**. Les tarifs d’entrée/sortie de modèles sont également listés sur les pages officielles.
- Les trois appels Moondream de cette évaluation ont retourné **343,2000 Neurons** au total. Deux réponses vides antérieures ne contenaient pas de métriques; cette consommation reste inconnue.
- L’API GraphQL quotidienne `aiInferenceAdaptiveGroups` a répondu HTTP 200 mais avec `not authorized for that account`. Le jeton n’a donc pas le droit de lire les métriques quotidiennes. Le type de forfait et le solde gratuit du jour n’ont pas été confirmés.
- Pour éviter toute dépense, aucun appel image n’a été fait à Llama, Mistral ou Qwen. Aucun réglage de paiement n’a été modifié.

### Méthode recommandée et état des exports

1. Extraire les limites des lignes et recadrer chaque groupe de produit avant analyse; conserver l’image source, la référence fournisseur lue et la preuve associée.
2. Utiliser d’abord un OCR pour le texte imprimé et les références; le VLM ne peut proposer qu’un type et une description.
3. Garder marque/modèle à `null` sauf texte commercial lisible directement ou preuve vérifiée; toute ressemblance de silhouette/logo reste une piste, jamais une confirmation.
4. Après accès lecture seule aux métriques Cloudflare, effectuer un pilote comparatif limité, en commençant par Mistral avec schéma JSON contraint. Rejeter toute sortie tronquée, répétée ou non ancrée dans l’image.
5. Mesurer la précision des références et des propositions sur des pages de plusieurs mises en page avant toute reprise par lots.

Aucune identification automatique n’a été ajoutée au CSV/JSON produit. Les fichiers d’évaluation contiennent les résultats du pilote et le comparatif, tandis que les cinq observations manuelles BT-B2 à BT-B6 restent séparées.

## État Git des deux copies locales

1. `C:\Users\David BAKO\Documents\Codex\2026-12-26\mission-finalisation-professionnelle-de-china-deal\work\CHINA-DEAL` : branche `improvements/catalogue-fiable`, HEAD `0bd925076d844baac34cf5957cf922af841ecd8f`; 25 fichiers suivis modifiés et six chemins non suivis. Cette révision est un ancêtre du commit d’analyse distant et en est derrière de 28 commits. Aucune de ces modifications n’a été changée.
2. `C:\Users\David BAKO\Documents\Codex\2026-12-26\mission-finalisation-professionnelle-de-china-deal\work\main-review` : branche `improvements/catalogue-fiable`, HEAD `b92480143ee14c3a21d05c95d81627e3f4604fc5`; neuf fichiers suivis modifiés. Sa ligne historique a divergé de la branche d’analyse distante (5 commits en avance, 7 en retard selon GitHub). Aucune de ces modifications n’a été changée.

`git fetch` ciblé n’a pas pu résoudre `github.com` (`Could not resolve host`). Les comparaisons ci-dessus proviennent des commits accessibles via le connecteur GitHub; elles ne comparent pas les fichiers de travail non commités. Aucun reset, checkout, nettoyage, écrasement, push ou modification des deux copies n’a eu lieu. Les commits/changes non commités n’ont donc pas été fusionnés.

## Tests exécutés

Commande : `python -m unittest discover -s tests -p 'test_*.py'`.

Résultat : **57 tests réussis** (51 auparavant, plus six tests du décodage des réponses Cloudflare : answer/caption, réponse vide, erreur de format, erreur de génération et interruption). Les tests unitaires n’ont effectué aucun appel réseau. Les trois inférences réelles du pilote sont comptées séparément plus haut.

Compilation avec `py_compile` des scripts d’analyse, du backend Cloudflare et des tests : réussie.

## Reprise

Depuis ce dossier de travail, avec un Python 3 disponible :

```powershell
python -m unittest discover -s tests -p 'test_*.py'
python -m py_compile scripts/analyze_shoes_catalog.py scripts/opencode_free_backend.py scripts/prepare_shoe_catalog_inventory.py
python scripts/prepare_shoe_catalog_inventory.py --images-dir 'C:\Users\David BAKO\OneDrive\Documents\Projet par défaut\CHINA_DEAL_images_extracted' --output-dir reports\shoe_catalog\inventory --partially-reviewed 'Big size shoes_page_1.jpg'
```

Ne pas lancer `analyze_shoes_catalog.py --live` pour le lot complet. Le backend Moondream parse maintenant les champs corrects, mais ses sorties ne passent pas le contrôle de fiabilité.

## Prochaine étape bloquée

Ne pas lancer les 496 images. Le pilote Moondream est rejeté et le compte refuse la lecture des métriques quotidiennes. Prochaine étape : donner au jeton une permission de lecture des analyses de compte (sans droits d’écriture ni de facturation), puis lancer un seul pilote Mistral avec image recadrée et OCR local disponible, en arrêtant tout appel si le compteur ne peut pas être vérifié. Les exports produit restent sans identification automatique jusqu’à validation.


