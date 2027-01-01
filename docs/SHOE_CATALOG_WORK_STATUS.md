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

## Backend visuel et limites

- Le code distant déclare `local-api` et `cli-jsonl`; il ne contient pas le transport `local-api-sse` décrit dans l’historique.
- Le processus OpenCode local ne démarre pas correctement sur ce Windows : l’exécutable fourni n’est pas reconnu comme application Windows valide. Aucun appel d’inférence n’a été lancé.
- Aucune clé d’API de vision n’est configurée dans l’environnement. Aucun moteur local de vision/OCR prêt à l’emploi n’a été trouvé. OpenCV et ONNX Runtime sont installés, mais aucun modèle/poids utilisable n’a été trouvé ou chargé.
- Cloudflare documente Moondream 3.1 pour l’entrée image et une allocation Workers AI de 10 000 Neurons par jour; l’accès demande toutefois un compte, un identifiant de compte et un jeton. Ils ne sont pas disponibles ici. Aucun appel n’a été fait à Cloudflare.
- Les tests hors ligne ne démontrent pas une capacité de reconnaissance commerciale réelle.

## État Git des deux copies locales

1. `C:\Users\David BAKO\Documents\Codex\2026-12-26\mission-finalisation-professionnelle-de-china-deal\work\CHINA-DEAL` : branche `improvements/catalogue-fiable`, HEAD `0bd925076d844baac34cf5957cf922af841ecd8f`; 25 fichiers suivis modifiés et six chemins non suivis. Cette révision est un ancêtre du commit d’analyse distant et en est derrière de 28 commits. Aucune de ces modifications n’a été changée.
2. `C:\Users\David BAKO\Documents\Codex\2026-12-26\mission-finalisation-professionnelle-de-china-deal\work\main-review` : branche `improvements/catalogue-fiable`, HEAD `b92480143ee14c3a21d05c95d81627e3f4604fc5`; neuf fichiers suivis modifiés. Sa ligne historique a divergé de la branche d’analyse distante (5 commits en avance, 7 en retard selon GitHub). Aucune de ces modifications n’a été changée.

`git fetch` ciblé n’a pas pu résoudre `github.com` (`Could not resolve host`). Les comparaisons ci-dessus proviennent des commits accessibles via le connecteur GitHub; elles ne comparent pas les fichiers de travail non commités. Aucun reset, checkout, nettoyage, écrasement, push ou modification des deux copies n’a eu lieu. Les commits/changes non commités n’ont donc pas été fusionnés.

## Tests exécutés

Commande :

```powershell
python -m unittest discover -s tests -p 'test_*.py'
```

Résultat : **51 tests réussis** (47 tests du dépôt, dont un test d’export étendu, et quatre nouveaux tests d’inventaire). Compilation avec `py_compile` : réussie pour les deux scripts d’analyse, le script d’inventaire et les tests. Aucun appel réseau ni modèle n’a été utilisé par ces tests.

## Reprise

Depuis ce dossier de travail, avec un Python 3 disponible :

```powershell
python -m unittest discover -s tests -p 'test_*.py'
python -m py_compile scripts/analyze_shoes_catalog.py scripts/opencode_free_backend.py scripts/prepare_shoe_catalog_inventory.py
python scripts/prepare_shoe_catalog_inventory.py --images-dir 'C:\Users\David BAKO\OneDrive\Documents\Projet par défaut\CHINA_DEAL_images_extracted' --output-dir reports\shoe_catalog\inventory --partially-reviewed 'Big size shoes_page_1.jpg'
```

Ne pas lancer `analyze_shoes_catalog.py --live` tant qu’un backend capable de renvoyer du texte fondé sur l’image n’a pas été vérifié sur un petit pilote et que sa consommation n’est pas connue.

## Prochaine étape bloquée

Il faut un accès à un backend d’analyse visuelle utilisable sans dépense non autorisée. Une fois l’accès fourni, faire un pilote de quelques pages, vérifier les réponses contre les images, puis seulement préparer les lots. Jusqu’à cette validation, les 495 autres pages demeurent non examinées et les 496 pages demeurent en attente d’analyse automatique.
