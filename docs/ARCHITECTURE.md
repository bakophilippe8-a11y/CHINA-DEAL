# Points d’intégration

## État présent

Le navigateur charge la source statique et utilise le contrat asynchrone `catalog.list()` et `catalog.get(id)`. Les pages gèrent les états vide, indisponible et erreur. Le panier est une sélection locale d’identifiants et de quantités. Le catalogue publié ne contient actuellement aucune référence.

## Contrats proposés pour le serveur

Ces interfaces décrivent le travail futur. Aucune route serveur de commerce ou d’identité n’est disponible dans cette version.

| Domaine | Responsabilité |
| --- | --- |
| Catalogue | Un adaptateur HTTP remplace le dépôt statique. Le serveur renvoie uniquement les références publiées et valide les catégories et prix. Les erreurs réseau doivent remonter à l’interface. |
| Identité | Un service d’identité établit une session côté serveur. Les droits sont vérifiés sur chaque ressource privée. Les cookies de session doivent être sécurisés et les opérations sensibles protégées contre les requêtes intersites. |
| Panier | La sélection locale peut être importée après authentification. Le serveur vérifie les références et calcule les montants à partir de ses propres données. |
| Commandes | Une API crée une commande après validation des conditions par le client. Elle conserve les montants confirmés, les transitions d’état et une clé d’idempotence. |
| Paiements | Un adaptateur du prestataire crée une demande depuis le serveur. Le statut est confirmé par une notification authentifiée et dédupliquée. Le retour du navigateur ne suffit pas à confirmer un paiement. |
| Contact | Une API reçoit les demandes après validation, contrôle des abus et définition de leur conservation. Le succès est affiché uniquement après réception confirmée. |

Les secrets, les données de paiement et les décisions d’autorisation restent côté serveur. Les prix et quantités transmis par le navigateur ne font jamais autorité. Avant activation, prévoir les états d’attente, d’échec, de reprise et les tests de contrat de chaque adaptateur.
