# Connexion à Supabase

Le serveur accepte une base PostgreSQL Supabase. La migration crée les tables `china_deal_private.clients` et `china_deal_private.sessions`. Les champs du client comprennent nom, prénom, téléphone, ville, quartier et adresse facultative. Les mots de passe sont hachés côté serveur.

## Configuration du projet

1. Se connecter au tableau de bord Supabase et sélectionner le projet CHINA DEAL approprié. La migration doit être exécutée avec le rôle propriétaire du projet.
2. Dans le SQL Editor, exécuter `db/migrations/001_accounts.sql`. Il est également possible de lancer la migration depuis le serveur avec une connexion privée configurée à l’étape suivante.
3. Dans **Connect**, récupérer la chaîne PostgreSQL du **Session pooler** ou de la connexion directe. Copier `.env.example` vers `.env` sur la machine du serveur et renseigner `CHINA_DEAL_DATABASE_URL` avec la chaîne complète. Ne jamais envoyer cette valeur dans le chat, Git ou le navigateur. Si le certificat du serveur le demande, renseigner `CHINA_DEAL_DATABASE_CA` avec le chemin du certificat racine fourni par Supabase. La vérification TLS reste active.
4. Avec cette configuration, exécuter `npm run db:migrate` si la migration n’a pas déjà été appliquée, puis redémarrer `npm run serve`. Le serveur utilise PostgreSQL dès que la variable de connexion est définie. Une erreur de connexion ne déclenche pas de retour silencieux vers SQLite.
5. Vérifier une inscription avec un compte de test autorisé, puis consulter les lignes dans le SQL Editor ou avec `npm run clients` sur le serveur. Le schéma privé n’est pas exposé par la Data API.

La migration est réexécutable. Elle ne transfère aucune donnée SQLite existante. Une éventuelle reprise de comptes demande une sauvegarde et une migration contrôlée.

## Sécurité et limites

Les tables ont la sécurité au niveau des lignes activée et aucun accès accordé aux rôles `anon` ou `authenticated`. Le serveur utilise une connexion propriétaire privée. L’authentification actuelle est gérée par CHINA DEAL avec des sessions HttpOnly et des mots de passe hachés. La vérification du téléphone, la récupération de compte et les autorisations du personnel restent à mettre en place avant ouverture publique.

Définir `CHINA_DEAL_ORIGIN` avec l’origine HTTPS exacte en production, protéger les secrets et les sauvegardes, et définir une politique de conservation des données.

Documentation officielle [connexions PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres) et [sécurité des lignes](https://supabase.com/docs/guides/database/postgres/row-level-security).
