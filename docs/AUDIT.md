# Audit technique

## État initial

La PR #1, au commit `4a060f1`, retirait les quinze produits de démonstration, la connexion locale simulée, les confirmations de commande et de contact, et plusieurs promesses commerciales non vérifiées. Elle corrigeait aussi l’injection du terme de recherche dans le titre. Ces changements ont été conservés dans leur intention.

La comparaison avec `main` à `1629cfc` portait sur douze fichiers. La PR signalait que les tests de navigation dans un navigateur restaient à effectuer.

## Constats et corrections

| Constat | Correction |
| --- | --- |
| Image d’accueil et image promotionnelle absentes du dépôt | Illustration vectorielle locale et fond CSS autonome |
| Huit univers annoncés pour cinq catégories | Libellés corrigés, grille adaptée |
| Ancien utilisateur local encore lu par l’en-tête | Suppression de la lecture et des fonctions d’identité simulée |
| Panier effacé à l’ouverture lorsque les références étaient inconnues | Validation des données locales et retrait explicite des références |
| Catégorie inconnue remplacée silencieusement par la première | État introuvable et lien vers le répertoire |
| Données du catalogue interpolées dans du HTML | Création de nœuds DOM et insertion de texte |
| Stockage local corrompu ou inaccessible | Validation, limites de quantité et stockage temporaire en mémoire |
| Recherche vide et filtres peu utiles | Recherche insensible aux accents, catégories correspondantes, filtres et tri conservés |
| Scripts intégrés et dépendances externes de polices | Scripts locaux, politique CSP et ressources locales |
| Carrousel automatique et liens des diapositives masquées | Navigation manuelle, état accessible et éléments inactifs exclus du clavier |
| Navigation mobile débordante | Navigation adaptable et grilles responsives |
| Absence de tests reproductibles | Tests du domaine, parcours navigateur et configuration d’intégration continue |

## Fichiers concernés

- Pages révisées `index.html`, `categories.html`, `categorie.html`, `offres.html`, `recherche.html`, `produit.html`, `panier.html`, `connexion.html`, `contact.html`, `faq.html`, `a-propos.html`.
- Code révisé `data.js`, `script.js`, `styles.css`.
- Code ajouté `catalogue.js`, `pages.js`, `server.js`, `assets/marketplace.svg`, `assets/favicon.svg`.
- Outillage ajouté `package.json`, `package-lock.json`, `playwright.config.js`, `tests/domain.test.js`, `tests/run-browser.js`, `tests/browser/storefront.spec.js`, `.github/workflows/ci.yml`.
- Documentation `README.md`, `docs/AUDIT.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` et règles `.gitignore`.

## Vérifications locales

- `npm test` a réussi avec six tests de domaine.
- `npm run test:browser` a réussi avec neuf parcours Chromium, exécutés dans Chrome local. Les parcours couvrent les pages, catégories, recherche, erreurs, panier, rendu de données et mobile.
- `npm audit` a signalé zéro vulnérabilité au moment de la vérification.
- Les rendus de l’accueil ont été inspectés en 1440 et 375 pixels de largeur. Une recette sur appareils réels reste nécessaire.

## Limites de la première livraison

La vitrine demeure statique. Les données commerciales, l’identité serveur, les demandes, les commandes et les paiements doivent être intégrés et validés avant ouverture. Le panier est local au navigateur et ses quantités ne représentent aucune disponibilité fournisseur. Les tests ne couvrent pas de services externes réels.

## Mise à jour des comptes et de la navigation

Les comptes utilisent exclusivement PostgreSQL Supabase pour les profils et sessions. Les profils comprennent nom, prénom, téléphone, ville, quartier et adresse facultative. Un opérateur autorisé peut consulter les coordonnées avec `npm run clients` sur un serveur configuré. La vérification du téléphone et la récupération de compte restent à prévoir avant ouverture publique.

Le bouton « Toutes les catégories » ouvre et ferme un menu accessible au clavier sur chaque page. Les tests locaux couvrent les inscriptions, sessions, modifications de profil, refus d’accès, navigation, retour arrière et réessai après erreur. Dix tests de domaine et treize parcours navigateur ont réussi.
