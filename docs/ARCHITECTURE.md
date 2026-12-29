# Points d’intégration

## État présent

Le navigateur utilise `GET /api/catalog` via le contrat asynchrone `catalog.list()` et `catalog.get(id)`. PostgreSQL conserve les références et leur état de publication. Les pages gèrent les états vide, indisponible et erreur. Le panier est une sélection locale d’identifiants et de quantités.

Le serveur fournit aussi `/api/register`, `/api/login`, `/api/logout`, `/api/session` et `/api/profile`. PostgreSQL Supabase conserve les profils, les hachages de mots de passe et les hachages de jetons de session. Les clients ne peuvent lire et modifier que leur propre profil. Voir [Supabase](SUPABASE.md) pour la configuration PostgreSQL.

## Intégrations complémentaires

Les responsabilités ci-dessous distinguent les services existants et les extensions nécessaires à une ouverture commerciale.

| Domaine | Responsabilité |
| --- | --- |
| Catalogue | L’API renvoie uniquement les références publiées. Un outil privé importe et publie les données validées. Voir [Catalogue](CATALOGUE.md). |
| Identité | Le service serveur établit une session et vérifie l’origine des mutations, avec limitation de débit partagée dans `china_deal_private.rate_limits`. Ajouter la vérification du téléphone, la récupération et les autorisations du personnel avant la mise en ligne. |
| Panier | La sélection locale peut être importée après authentification. Le serveur vérifie les références et calcule les montants à partir de ses propres données. |
| Commandes | `POST /api/orders` enregistre une demande en attente après vérification des prix et de la session. Une clé d’idempotence évite les doublons. L’opérateur confirme les conditions et fait avancer les étapes. |
| Paiements | Un adaptateur du prestataire crée une demande depuis le serveur. Le statut est confirmé par une notification authentifiée et dédupliquée. Le retour du navigateur ne suffit pas à confirmer un paiement. |
| Contact | Une API reçoit les demandes après validation, contrôle des abus et définition de leur conservation. Le succès est affiché uniquement après réception confirmée. |

Les secrets, les données de paiement et les décisions d’autorisation restent côté serveur. Les prix et quantités transmis par le navigateur ne font jamais autorité. Avant activation, prévoir les états d’attente, d’échec, de reprise et les tests de contrat de chaque adaptateur.
