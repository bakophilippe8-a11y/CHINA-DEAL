# Feuille de route

1. **Validation métier** — Confirmer les références, fournisseurs, droits sur les visuels, prix, conditions d’achat à la demande, frais et délais. Définir le processus de validation et de retrait des publications.
2. **Backend et données** — Choisir une API et une base relationnelle. Modéliser catégories, références, versions de prix et informations fournisseurs. Ajouter migrations, validation serveur, journalisation et sauvegardes testées. Remplacer le dépôt statique par un adaptateur HTTP respectant `list()` et `get(id)`.
3. **Comptes et accès** — Intégrer un service d’identité éprouvé, sessions sécurisées, récupération de compte et autorisations côté serveur. Prévoir consentement, durée de conservation et suppression des données personnelles.
4. **Commandes** — Définir les états et transitions, recalculer les montants côté serveur, confirmer les conditions avec le client et gérer les requêtes répétées. Synchroniser le panier et traiter les changements de prix ou de disponibilité.
5. **Paiements** — Sélectionner un prestataire après validation commerciale. Intégrer son environnement de test, vérifier les notifications signées et leur idempotence, traiter échecs et remboursements. Activer uniquement après validation des parcours.
6. **Contact et exploitation** — Configurer un canal de réception vérifié, protection contre les abus, suivi des demandes et politiques de confidentialité. Déployer sous HTTPS avec en-têtes adaptés, supervision et procédure de restauration.
7. **Recette avant lancement** — Tester sur appareils réels, navigateurs et connexions lentes. Vérifier accessibilité, sécurité, autorisations, interruptions réseau, paiements refusés et restauration. Publier après validation métier.

Les étapes 2 à 6 nécessitent des choix de prestataires et des accès qui ne sont pas présents dans ce dépôt.
