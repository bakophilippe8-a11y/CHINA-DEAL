# Feuille de route

1. **Validation métier** — Confirmer les références, fournisseurs, droits sur les visuels, prix, conditions d’achat à la demande, frais et délais. Définir le processus de validation et de retrait des publications.
2. **Catalogue** — Importer les références vérifiées dans PostgreSQL via l’outil privé. Prévoir ensuite la gestion des fournisseurs, des variantes, de l’historique des prix et une interface de gestion avec droits du personnel. Tester les sauvegardes et restaurations.
3. **Comptes et accès** — Les profils et sessions sont enregistrés dans PostgreSQL Supabase, avec limitation de débit partagée en base. Ajouter la vérification du téléphone, la récupération de compte, les autorisations du personnel et une protection adaptée à la production. Prévoir consentement, durée de conservation et suppression des données personnelles.
4. **Commandes** — Les demandes en attente, contrôles de prix, transitions et clés d’idempotence sont en place. Ajouter la confirmation explicite des conditions par le client, la gestion de disponibilité, les notifications et les frais validés.
5. **Paiements** — Sélectionner un prestataire après validation commerciale. Intégrer son environnement de test, vérifier les notifications signées et leur idempotence, traiter échecs et remboursements. Activer uniquement après validation des parcours.
6. **Contact et exploitation** — Configurer un canal de réception vérifié, protection contre les abus, suivi des demandes et politiques de confidentialité. Déployer sous HTTPS avec en-têtes adaptés, supervision et procédure de restauration.
7. **Recette avant lancement** — Tester sur appareils réels, navigateurs et connexions lentes. Vérifier accessibilité, sécurité, autorisations, interruptions réseau, paiements refusés et restauration. Publier après validation métier.

Les étapes restantes nécessitent des décisions métier, des accès d’exploitation et, selon les services retenus, des prestataires.
