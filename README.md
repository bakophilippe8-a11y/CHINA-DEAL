# CHINA DEAL

Vitrine de la marketplace CHINA DEAL, en français. Le catalogue de production est vide en attendant des références validées. Les cinq catégories sont conservées.

## Démarrage

Prérequis conseillés pour le développement, Node.js 22 ou version ultérieure et npm.

```sh
npm ci
npm run serve
```

Ouvrir http://127.0.0.1:4173. La variable `PORT` permet de changer le port. Le serveur fourni sert uniquement les fichiers publics autorisés pour le développement local. Le site peut aussi être hébergé sur un serveur statique avec les fichiers HTML, JS, CSS et `assets/`.

## Vérifications

```sh
npm test
npx playwright install chromium
npm run test:browser
```

Sur une machine disposant de Google Chrome, `PLAYWRIGHT_CHROME=1` permet d’utiliser ce navigateur. Sous PowerShell, utiliser `$env:PLAYWRIGHT_CHROME='1'`. Les tests navigateur lancent un serveur temporaire sur un port libre. Les données de test sont injectées uniquement dans les requêtes du navigateur de test.

## Organisation

- `data.js` contient les catégories et la source statique du catalogue. Aucun produit n’est publié par défaut.
- `catalogue.js` valide les références, fournit la recherche et le stockage local du panier, et expose un dépôt de catalogue asynchrone.
- `script.js` initialise les services partagés et le carrousel manuel.
- `pages.js` affiche les pages dynamiques avec des nœuds DOM et du texte pour les données variables.
- Les pages HTML et `styles.css` portent l’identité visuelle. L’illustration locale se trouve dans `assets/marketplace.svg`.
- `server.js` sert la vitrine en local avec des en-têtes de sécurité.
- `tests/` contient les tests du domaine et les parcours Chromium.

## Catalogue

Une référence publiée possède un `id` stable composé de lettres, chiffres, tirets ou underscores, un `name` et un `categorySlug` figurant dans les cinq catégories. Les champs `description` et `price` sont facultatifs. Le prix, lorsqu’il est confirmé, est un entier positif ou nul en FCFA. Un prix absent est affiché comme « Prix à confirmer ». La publication exige une validation métier préalable des références et des conditions commerciales.

Le dépôt expose `list()` et `get(id)`, qui renvoient des promesses. Une future implémentation HTTP pourra conserver ce contrat et gérer les erreurs réseau. Le panier conserve uniquement des identifiants et quantités dans le navigateur. Les références devenues indisponibles restent visibles jusqu’à leur retrait explicite. Le stockage bloqué entraîne un fonctionnement temporaire sur la page.

## Services et sécurité

Les comptes, la réception des demandes, la validation des commandes et les paiements ne sont pas intégrés. Aucun mot de passe ni donnée de paiement n’est collecté. Le panier local ne constitue pas une commande.

La politique CSP des pages limite les scripts et styles aux ressources locales. Pour la production, configurer également les en-têtes HTTP, notamment `Content-Security-Policy` avec `frame-ancestors`, `X-Content-Type-Options` et `Referrer-Policy`, ainsi que HTTPS. La directive `frame-ancestors` nécessite un en-tête HTTP. Ne jamais placer de secrets dans les fichiers publics.

Consulter [l’audit](docs/AUDIT.md), [les points d’intégration](docs/ARCHITECTURE.md) et [la feuille de route](docs/ROADMAP.md).
