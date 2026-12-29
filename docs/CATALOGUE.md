# Import du catalogue

Le catalogue publié est lu depuis PostgreSQL Supabase par `GET /api/catalog`. Aucune référence commerciale n’est préchargée. Les cinq catégories restent définies dans `data.js`.

## Préparer les sources

Conserver le PDF original ou les liens fournisseurs et vérifier les droits d’utilisation des textes et visuels. Extraire uniquement les informations présentes dans les sources. Une capture d’écran n’est utile que si le document ou la page ne peut pas être transmis directement.

Préparer un fichier JSON contenant un tableau de références. Chaque entrée possède les champs suivants.

| Champ | Contenu |
| --- | --- |
| `id` | Identifiant stable, lettres, chiffres, tirets ou underscores, 80 caractères maximum |
| `categorySlug` | Une des cinq valeurs de `data.js` |
| `name` | Nom validé, 200 caractères maximum |
| `sourceRef` | Référence du document et page, ou URL fournisseur, conservée côté serveur |
| `description` | Texte vérifié, facultatif |
| `price` | Prix public confirmé en FCFA, entier positif ou nul, ou `null` si inconnu |
| `audience` | Pour les chaussures uniquement : `homme`, `femme` ou `unisexe`, seulement si confirmé |
| `shoeType` | Pour les chaussures uniquement : `sneakers`, `sport`, `ballerines`, `tissees`, `mocassins`, `ville`, `sandales` ou `autres`, seulement si confirmé |
| `imagePath` | Facultatif, chemin `/assets/catalogue/IDENTIFIANT.jpg` ou extension jpeg, png, webp, avif |

Placer les images autorisées dans `assets/catalogue/` avant l’import. Les visuels doivent être inclus dans le déploiement du serveur. Aucun téléchargement automatique depuis une URL n’est effectué.

## Enregistrer et publier

Sur un serveur autorisé, avec la connexion Supabase privée configurée et les migrations appliquées, lancer

```sh
npm run catalogue:import -- chemin/vers/references.json
```

L’import enregistre les références en brouillon. Après validation métier, lancer

```sh
npm run catalogue:import -- chemin/vers/references.json --publish
```

L’import est transactionnel. Un identifiant existant est mis à jour et son état de publication prend la valeur demandée. Réimporter sans `--publish` retire donc ces références du catalogue public. Les autres références restent intactes. Ne pas versionner les sources privées ni les secrets.

## Import des miniatures et tarifs fournisseur

L’outil `scripts/import-pdf-catalogue.js` importe un dossier contenant `products.jsonl` et `images/`. Chaque fiche conserve sa source et ses tarifs d’origine dans le schéma privé.

```sh
node scripts/import-pdf-catalogue.js chemin/vers/dossier --publish --commission=500
```

La commission est ajoutée à chaque tarif converti. Lorsqu'une source contient plusieurs variantes tarifaires, le site retient un seul prix public : le tarif fournisseur le plus élevé, commission incluse, arrondi au multiple de 50 FCFA supérieur (les prix finissent donc par 00 ou 50). Le détail fournisseur reste privé côté serveur. La disponibilité reste à confirmer. Les miniatures sont accessibles uniquement pour les fiches publiées.

Pour les chaussures, renseigner `audience` et `shoeType` uniquement lorsque le fournisseur confirme ces caractéristiques. Les filtres Homme, Femme, Unisexe et les modèles s'appuient sur ces champs ; une fiche non classifiée reste visible dans « Tous » et ne doit pas être attribuée automatiquement à un public. L’option `--limit=20` permet de vérifier un premier lot.

## Mettre à jour les noms des fiches PDF

Préparer un tableau JSON de fiches vérifiées contenant `id`, `name`, `reference` et `description`. Conserver les références fournisseur et éviter d’attribuer un nom de modèle ou une marque absents de la source.

```sh
node scripts/update-catalogue-names.js chemin/vers/fiches.json
node scripts/update-catalogue-names.js chemin/vers/fiches.json --apply
```

La première commande valide le fichier sans écrire. La seconde met à jour les fiches PDF existantes dans une transaction, sans changer leurs images, tarifs ou état de publication.

## Demandes depuis le panier

Un client connecté disposant d’un téléphone, d’une ville et d’un quartier peut envoyer une demande pour des références publiées dont le prix est connu. Le serveur contrôle les prix et conserve un instantané des articles et des coordonnées. La demande reste en attente de confirmation. Les frais, la disponibilité et les délais doivent être confirmés par l’équipe. Aucun paiement n’est effectué.

L’opérateur peut faire avancer les étapes avec `npm run order` sur un serveur autorisé. Une étape ne peut pas être sautée. Une annulation est possible avant la livraison. Le montant affiché correspond au sous-total des articles.
