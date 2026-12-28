# CHINA DEAL

Vitrine de la marketplace CHINA DEAL, en français. Le catalogue de production est vide en attendant des références validées. Les cinq catégories sont conservées.

## Démarrage

Prérequis pour le développement, Node.js 22.13 ou version ultérieure et npm. Les comptes nécessitent une connexion PostgreSQL Supabase.

```sh
npm ci
npm run serve
```

Ouvrir http://127.0.0.1:4173. La variable `PORT` permet de changer le port. Garder le terminal ouvert pendant la consultation. Un hébergement statique peut afficher la vitrine, mais les comptes nécessitent le serveur Node.js.

## Comptes clients

Depuis « Connexion ou inscription », choisir « Inscription » pour créer un compte ou « Connexion » pour accéder à un compte existant. Renseigner nom, prénom, téléphone, ville, quartier et adresse facultative. La ville et le quartier sont libres. Un numéro local de huit chiffres est normalisé avec l’indicatif +226. Le téléphone et le mot de passe permettent ensuite de se connecter.

Après une inscription ou une connexion réussie, le visiteur est redirigé vers l’accueil avec un message de bienvenue ; l’en-tête affiche « Mon compte · Prénom » sur toutes les pages, et « Connexion ou inscription » après déconnexion. Le prénom affiché est conservé uniquement dans `sessionStorage` de l’onglet, jamais dans `localStorage`.

Les profils sont enregistrés uniquement dans PostgreSQL Supabase. Sans connexion configurée, le service des comptes est indisponible. Suivre [la procédure de connexion](docs/SUPABASE.md). Un opérateur autorisé peut consulter les coordonnées avec `npm run clients` sur un serveur configuré. Protéger ce terminal et la base, qui contiennent des données personnelles.

Les mots de passe sont hachés avec scrypt. Les sessions utilisent des cookies HttpOnly et SameSite. Les tentatives sont limitées dans PostgreSQL (`china_deal_private.rate_limits`) : 200 requêtes par adresse IP et 10 tentatives de connexion ou d’inscription par numéro de téléphone sur 15 minutes. La vérification de possession du téléphone, la récupération du mot de passe et la gestion des droits d’un personnel distant restent à mettre en place avant une ouverture publique.

## Espace « Mon compte », suivi et parrainage

La page `compte.html` regroupe trois sections réservées au client connecté :

- **Mes informations** : consultation et modification du profil (le changement de téléphone exige le mot de passe actuel).
- **Mes commandes** : liste des commandes enregistrées, frise des étapes (confirmée → fournisseur → usine → en transit → arrivée au Burkina Faso → livrée), historique des événements et **décompte jusqu’à la réception au Burkina Faso** affiché en heure de Ouagadougou (GMT+0), par exemple « J-3 », « Demain : 24 h » ou « Aujourd’hui : 2 h ».
- **Mon parrainage** : code personnel à partager, lien `connexion.html?parrain=CODE`, progression vers le seuil (5 filleuls inscrits par défaut, configurable dans `china_deal_private.referral_config`), classement des **5 premiers parrains à atteindre le seuil** et lots associés (1er ordinateur, 2e téléphone, 3e bon d’achat, 4e et 5e somme d’argent, modifiables dans `china_deal_private.referral_prizes`). Les codes des autres parrains ne sont jamais affichés.

Aucune commande ni aucun parrain n’est inventé : les écrans affichent des états vides tant que les données réelles n’existent pas. Les commandes sont enregistrées et mises à jour uniquement par l’équipe via l’outil privé `npm run order` (voir `scripts/manage-orders.js`), jamais par une route publique :

```sh
npm run order -- --action create --phone +22670000000 --amount 15000 --arrival 2027-01-05T10:00:00Z
npm run order -- --action update --ref CD-XXXX --status en_transit --note "Départ de l’usine"
```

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
- `server.js` sert la vitrine et l’API locale. `accounts.js` et `accounts-api.js` gèrent les comptes et sessions. `account-ui.js` pilote les formulaires.
- `clients.js` permet au responsable local de consulter les coordonnées sans afficher les mots de passe.
- `tests/` contient les tests du domaine et les parcours Chromium.

## Catalogue

Une référence publiée possède un `id` stable composé de lettres, chiffres, tirets ou underscores, un `name` et un `categorySlug` figurant dans les cinq catégories. Les champs `description` et `price` sont facultatifs. Le prix, lorsqu’il est confirmé, est un entier positif ou nul en FCFA. Un prix absent est affiché comme « Prix à confirmer ». La publication exige une validation métier préalable des références et des conditions commerciales.

Le dépôt expose `list()` et `get(id)`, qui renvoient des promesses. Une future implémentation HTTP pourra conserver ce contrat et gérer les erreurs réseau. Le panier conserve uniquement des identifiants et quantités dans le navigateur. Les références devenues indisponibles restent visibles jusqu’à leur retrait explicite. Le stockage bloqué entraîne un fonctionnement temporaire sur la page.

## Services et sécurité

Les comptes nécessitent le serveur et la connexion Supabase. La réception des demandes, la validation des commandes et les paiements restent à intégrer. Le panier local ne constitue pas une commande.

La politique CSP des pages limite les scripts et styles aux ressources locales. Le serveur ajoute `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security` en HTTPS et des en-têtes de cache ; il publie aussi `/robots.txt` et `/sitemap.xml` à partir de l’origine configurée. Les corps JSON sont plafonnés à 8 Ko et les origines des mutations sont vérifiées.

Variables utiles : `PORT`, `CHINA_DEAL_DATABASE_URL`, `CHINA_DEAL_DATABASE_CA`, `CHINA_DEAL_ORIGIN` (origine HTTPS exacte en production), `CHINA_DEAL_TRUST_PROXY=1` (uniquement derrière un reverse proxy contrôlé), `CHINA_DEAL_SUPABASE_PROJECT` et `CHINA_DEAL_SUPABASE_HOST` pour `npm run connect:supabase`. Voir `.env.example`.

Avant une mise en ligne, prévoir HTTPS, définir `CHINA_DEAL_ORIGIN` à l’origine HTTPS exacte, protéger les secrets et les sauvegardes, organiser la suppression des données personnelles et terminer la vérification du téléphone. Le serveur local écoute uniquement sur 127.0.0.1. Une revue de sécurité et un déploiement adapté restent nécessaires. Ne jamais publier `.env` ni les fichiers serveur.

Consulter [l’audit](docs/AUDIT.md), [les points d’intégration](docs/ARCHITECTURE.md) et [la feuille de route](docs/ROADMAP.md).
