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

Le pilote ne présente pas les prix ou tailles imprimés comme une disponibilité réelle. Les marques, modèles et confirmations commerciales restent `null`.

## Changements locaux isolés

Dans `scripts/analyze_shoes_catalog.py`, le schéma d’export conserve maintenant `supplier_reference` et `visual_evidence` séparément. La référence fournisseur n’est jamais construite à partir du nom d’image. Elle reste vide si elle n’est pas renvoyée après lecture de la page. Les preuves visuelles sont exportées comme liste JSON et comme texte séparé par des points-virgules dans le CSV.

`scripts/prepare_shoe_catalog_inventory.py` prépare un inventaire sans appel de modèle; il vérifie les entrées, les fichiers manquants et les doublons binaires exacts. Il ne crée pas de données produit et ne marque aucune image comme analysée.

Ces changements ont été préparés hors des copies locales existantes. La publication de ce travail se fait sur une branche dédiée partant du commit d’analyse; les copies locales et leurs modifications restent intactes.

## Backend visuel Cloudflare / Moondream

- Authentification et découverte de modèle confirmées : `@cf/moondream/moondream3.1-9B-A2B`. Le schéma officiel expose `task` (query/caption/point/detect), `image` en URL HTTPS ou Data URI base64, `question`, `caption_length`, `max_tokens`, et les sorties `answer`, `caption`, `finish_reason`, `metrics`, `objects`, `points`, `reasoning`.
- Endpoint testé : `POST /accounts/{account_id}/ai/run/@cf/moondream/moondream3.1-9B-A2B`. Le corps est envoyé directement, sans enveloppe model/input/options, avec une Data URI JPEG.
- Cause du résultat précédemment déclaré vide : l’API renvoie un objet imbriqué `result.result.answer` ou `result.result.caption`; l’usage est sous `result.usage`. Le parseur cherchait au mauvais niveau et ne lisait donc ni texte ni Neurons.
- Le parseur dédié se trouve dans `scripts/cloudflare_moondream_backend.py`. Il classe les réponses comme description, réponse vide, erreur de format, erreur de génération ou génération interrompue; il conserve une ligne de diagnostic expurgée dans `reports/shoe_catalog/cloudflare_pilot/cloudflare_diagnostics.jsonl`. Aucun jeton, en-tête Authorization ni image base64 n’y est conservé.
- Pilote réel de cette reprise : une image distincte (`Big size shoes_page_1.jpg`), trois appels d’inférence :
  - `caption` : HTTP 200, 54,9545 Neurons, finish_reason `length`. Une description est revenue, mais elle invente des références BT-B7 à BT-B10 au-delà de la zone visible, donc sortie rejetée comme non fiable.
  - `query` avec la consigne catalogue existante : HTTP 200, 191,6182 Neurons, finish_reason `length`, 1 536 tokens produits. Sortie tronquée, références répétées, marque Nike alléguée sans indice visible; rejetée.
  - `query` avec consigne resserrée et limite 768 tokens : HTTP 200, 96,6273 Neurons, finish_reason `length`, 768 tokens produits. Sortie encore tronquée et répétitive; rejetée.
- Une requête mal encodée sur le chemin du modèle a aussi renvoyé HTTP 400 « No route for that URI »; aucun appel de modèle n’a été produit. Cette erreur n’est pas une analyse.
- Résultat validé : **0 image**. Une image a été soumise à l’analyse, mais aucune sortie automatique n’a passé le contrôle visuel. Les deux appels précédents à réponse vide ont des métriques absentes; leur consommation reste inconnue. Consommation observable de cette reprise : **343,2000 Neurons**. Aucun coût monétaire ne peut être attribué sans connaître le niveau de compte et le quota restant.
- Les réponses et compteurs bruts expurgés sont disponibles dans le diagnostic JSONL. Les marques/modèles non lisibles restent non identifiés; aucun résultat pilote n’a été ajouté aux exports produit.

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
python -m unittest discover -s tests -p ''test_*.py''
python -m py_compile scripts/analyze_shoes_catalog.py scripts/opencode_free_backend.py scripts/prepare_shoe_catalog_inventory.py
python scripts/prepare_shoe_catalog_inventory.py --images-dir ''C:\Users\David BAKO\OneDrive\Documents\Projet par défaut\CHINA_DEAL_images_extracted'' --output-dir reports\shoe_catalog\inventory --partially-reviewed ''Big size shoes_page_1.jpg''
```

Ne pas lancer `analyze_shoes_catalog.py --live` tant qu’un backend capable de renvoyer du texte fondé sur l’image n’a pas été vérifié sur un petit pilote et que sa consommation n’est pas connue.

## Prochaine étape bloquée

Ne pas lancer les 496 images. Le pilote reste non fiable : aucune réponse query complète n’a été produite, et la caption extrapole des références absentes de la zone visible. Cloudflare documente une allocation de 10 000 Neurons par jour; au-delà, les requêtes échouent sur le plan Free et sont facturées sur le plan Paid. Le niveau du compte, le quota quotidien restant et la consommation des deux anciennes réponses vides n’ont pas pu être vérifiés. Il n’est donc pas démontré qu’un traitement complet respecterait l’interdiction de facturation. Il faut également résoudre la qualité et la complétude Moondream avant de compter toute image.
