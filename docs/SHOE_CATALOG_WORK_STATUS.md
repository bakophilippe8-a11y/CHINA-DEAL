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
- Le processus OpenCode local ne démarre pas correctement sur ce Windows : l’exécutable fourni n’est pas reconnu comme application Windows valide. Aucun appel d’inférence n’a été lancé par ce backend.
- Cloudflare Workers AI a été vérifié sans modifier les réglages de facturation. Les variables de compte et de jeton étaient présentes dans l’environnement utilisateur Windows; leurs valeurs n’ont pas été affichées. La vérification du jeton a réussi (HTTP 200).
- La recherche des modèles du compte a trouvé `@cf/moondream/moondream3.1-9B-A2B`, prévu pour image-vers-texte. Le schéma officiel renvoie les champs d’entrée image/question et les champs de sortie answer/caption/objects, ce qui confirme que la forme de requête est compatible.
- Deux essais d’inférence ont été envoyés, chacun avec une image JPEG et une question de lecture :
  - `Big size shoes_page_1.jpg` (406 793 octets) : HTTP 200 en 2,14 s, mais `result` était vide.
  - `Carbon plate sports shoes_page_1.jpg` (420 584 octets) : HTTP 200 en 1,91 s, mais `result` était vide.
- Aucun des deux appels n’a fourni `answer`, `caption` ou métriques d’usage. Les réponses HTTP 200 ne constituent donc pas un résultat d’analyse visuelle. Le pilote demandé n’est pas validé; aucun autre fichier n’a été envoyé.
- La lecture du niveau d’abonnement Cloudflare a été refusée (HTTP 403). Comme les réponses d’inférence ne contenaient pas de métriques, la consommation de Neurons et le coût éventuel sont inconnus. Aucun changement de facturation ou de paiement n’a été effectué; il n’est pas possible de certifier ici la consommation nulle.
- Aucune clé d’API de vision distincte ni aucun modèle local prêt à l’emploi n’a été trouvé. Les tests hors ligne ne démontrent pas une capacité de reconnaissance commerciale réelle.
- Décision : arrêt avant le lot des 491 images restantes, jusqu’à ce que les réponses du modèle soient exploitables et que la consommation soit vérifiable. Les 496 images de l’inventaire restent en attente d’analyse automatique.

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

Le pilote Cloudflare n’a produit aucune réponse visuelle exploitable sur deux images; la consommation du quota n’a pas pu être lue. Ne pas lancer le traitement des 496 images tant que le retour du modèle et un moyen de contrôler la consommation ne sont pas établis sans dépense non autorisée.
