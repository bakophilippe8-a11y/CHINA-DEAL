# CHINA DEAL

Marketplace en français, avec cinq catégories et une API Node.js reliée à PostgreSQL Supabase. Aucun produit commercial n’est préchargé.

## Démarrer

Utiliser Node.js 22.13 ou supérieur. Installer les dépendances avec `npm ci`. Configurer la connexion privée selon [la procédure Supabase](docs/SUPABASE.md), puis exécuter `npm run db:migrate` avec un compte autorisé à migrer le schéma. Lancer `npm run serve` et ouvrir [http://127.0.0.1:4173](http://127.0.0.1:4173). Le terminal doit rester ouvert pendant la consultation.

Sans connexion PostgreSQL, les services de comptes et de catalogue sont indisponibles. Ne jamais publier le fichier `.env`. Un déploiement statique seul ne fournit pas l’API.

## Comptes et demandes

Les clients peuvent s’inscrire et se connecter avec un téléphone ou une adresse email. Le profil conserve nom, prénom, téléphone, email facultatif, ville, quartier et adresse facultative. Les mots de passe sont hachés avec scrypt. Les sessions utilisent des cookies HttpOnly et SameSite. Modifier un téléphone ou une adresse email exige le mot de passe actuel.

Le panier conserve les identifiants et quantités dans le navigateur. Une demande envoyée par un client connecté est enregistrée en attente de confirmation. Le serveur vérifie les prix publiés et évite les doublons lors d’une nouvelle tentative. Les frais, la disponibilité et le délai restent à confirmer. Aucun paiement en ligne n’est activé.

Le client retrouve ses demandes, leur suivi et son parrainage dans « Mon compte ». L’équipe utilise `npm run order` sur un serveur autorisé pour mettre à jour les étapes. Exemple de commande opérateur, en remplaçant la référence par celle d’une demande réelle

```sh
npm run order -- --action update --ref CD-REFERENCE --status confirmee
```

Les tentatives de connexion sont limitées par adresse IP et identifiant normalisé. La vérification de possession du téléphone ou de l’email et la récupération de compte restent à développer avant l’ouverture publique.

## Catalogue

Les références sont importées en brouillon ou publiées par un opérateur autorisé. Voir [la procédure d’import](docs/CATALOGUE.md). Les sources fournisseurs et les droits sur les visuels doivent être validés avant publication.

## Google et déploiement

Google reste désactivé sans les variables `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et une origine HTTPS exacte dans `CHINA_DEAL_ORIGIN`. Configurer également l’URI de redirection `/api/google/callback` dans Google Console. Un email déjà associé à un compte ne déclenche aucune liaison automatique. Une procédure explicite de liaison reste à développer.

L’HTTPS et la configuration d’hébergement sont à finaliser avant une ouverture publique. `CHINA_DEAL_TRUST_PROXY=1` ne doit être utilisé que derrière un proxy contrôlé qui remplace les en-têtes transmis par le client. Voir `.env.example` pour les variables.

## Vérifications

```sh
npm test
npx playwright install chromium
npm run test:browser
```

Avec Chrome installé, définir `PLAYWRIGHT_CHROME=1` pour utiliser ce navigateur. Sous PowerShell, écrire `$env:PLAYWRIGHT_CHROME='1'`. Les tests utilisent une base PostgreSQL éphémère en mémoire et des références réservées aux tests.

## Documentation

- [Audit technique](docs/AUDIT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Connexion Supabase](docs/SUPABASE.md)
- [Catalogue](docs/CATALOGUE.md)
- [Feuille de route](docs/ROADMAP.md)
