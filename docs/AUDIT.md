# Audit technique

## Revue complémentaire et corrections

La PR n° 1 est déjà fusionnée dans GitHub. Cette revue complémentaire part de la version de `main` au commit `7f1d764` et se poursuit sur une branche dédiée.

| Constat | Correction |
| --- | --- |
| État OAuth généré en base64url et validé comme hexadécimal | Validation du format réel, comparaison avec un cookie HttpOnly du navigateur et consommation unique |
| Liaison automatique de comptes sur simple correspondance d’email | Connexion Google par identifiant Google uniquement, refus de liaison automatique |
| Limitation contournable via le champ `identifier` | Limitation par identifiant normalisé et haché, téléphone ou email |
| Changement d’adresse email sans mot de passe | Réauthentification exigée pour les coordonnées de connexion |
| Déconnexion de l’en-tête sans corps JSON valide | Suppression de session côté serveur vérifiée avant mise à jour de l’interface |
| Codes de parrainage d’autres clients transmis par l’API | Classement sans codes tiers et compteurs agrégés |
| Catalogue statique et absence de demande depuis le panier | Catalogue PostgreSQL avec import privé, demandes en attente, prix contrôlés côté serveur et déduplication |
| Étapes de commande modifiables dans un ordre arbitraire | Transitions contrôlées dans une transaction |

Les migrations ajoutent les tables et champs nécessaires sans publier de produits. La vérification des coordonnées, la récupération de compte, la gestion des droits du personnel, la confirmation des conditions commerciales et les paiements restent à réaliser. L’HTTPS est différé à la demande du responsable.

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

## Durcissement et finition

| Constat restant | Correction |
| --- | --- |
| Limitation de débit en mémoire par IP du socket, inefficace derrière un proxy et perdue au redémarrage | Table `china_deal_private.rate_limits` avec incrément atomique partagé : 200 requêtes/IP et 10 tentatives/téléphone sur 15 minutes ; `CHINA_DEAL_TRUST_PROXY` optionnel |
| Corps JSON lu sans borne réelle au-delà de 8 Ko | Plafond strict à 8 Ko avec vidage borné et réponse 413 |
| En-têtes de sécurité et de cache incomplets | `X-Frame-Options: DENY`, `Strict-Transport-Security` en HTTPS, `Cache-Control` adapté, `/robots.txt` et `/sitemap.xml` générés depuis l’origine configurée |
| Référence Supabase codée en dur dans le script de configuration | Paramètres `CHINA_DEAL_SUPABASE_PROJECT` et `CHINA_DEAL_SUPABASE_HOST`, documentés dans `.env.example` et `docs/SUPABASE.md` |
| Consultation des coordonnées clients sans trace | Horodatage sur `stderr` à chaque appel de `npm run clients` |
| Contraste de l’icône de recherche 2,10:1, cibles des points 10×10 px, absence de lien d’évitement | Icône sombre 9,19:1, cibles 24×24 px, lien « Aller au contenu » sur toutes les pages, `role="img"` sur le drapeau |
| Repli sans JavaScript du menu catégories supprimé par `replaceWith` | Lien conservé dans `<noscript>` |
| Page d’accueil sans pied de page, `meta description` absentes, faute dans `categories.html`, `ROADMAP.md` obsolète | Pied de page ajouté, descriptions par page, textes et documentation corrigés |

## Parcours compte après fusion

| Constat | Correction |
| --- | --- |
| Après inscription ou connexion, l'utilisateur restait sur `connexion.html` et l'en-tête affichait toujours « Connexion ou inscription » | Redirection vers l'accueil avec message de bienvenue, en-tête « Mon compte · Prénom » synchronisé sur toutes les pages via `sessionStorage`, réinitialisation à la déconnexion |

## Espace client, suivi et parrainage classé

| Élément | Réalisation |
| --- | --- |
| Compte client limité au formulaire de profil | Page `compte.html` avec onglets accessibles : informations modifiables, commandes et parrainage |
| Aucun suivi de commande | Tables privées `orders` et `order_events`, frise en 6 étapes, historique horodaté, isolation stricte par client, mises à jour par CLI opérateur uniquement |
| Aucun décompte | Date estimée de réception au Burkina Faso et décompte en jours/heures dans le fuseau `Africa/Ouagadougou` (GMT+0) |
| Aucun parrainage | Code personnel unique, code saisi à l’inscription (`?parrain=`), seuil en base, attribution atomique verrouillée des 5 premiers lots par ordre d’atteinte du seuil, classement sans exposer les codes des autres parrains |
| Données commerciales | Aucune commande, aucun parrain ni lot fictif : états vides explicites et outil d’exploitation `npm run order` |

## Parcours d’authentification séparé, email et Google

| Constat | Correction |
| --- | --- |
| Un seul lien « Connexion ou inscription » et des onglets sur une même page | Deux boutons distincts **S’inscrire** / **Se connecter** dans l’en-tête, vues `connexion.html` et `inscription.html` reliées par une transition glissante (panneau sombre de droite à gauche), bouton « ← Accueil », « Mot de passe oublié » honnête ; **comptes clients uniquement**, sans espace commerçant |
| Connexion par téléphone uniquement | Colonne `email` unique, identifiant email **ou** téléphone à l’inscription et à la connexion, contrainte `phone IS NOT NULL OR email IS NOT NULL` |
| Aucune connexion Google | Flux OAuth 2.1 + PKCE (`/api/google/start`, `/api/google/callback`), `state` et `code_verifier` à usage unique en base, session HttpOnly, rattachement au parrain ; activé uniquement avec `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `CHINA_DEAL_ORIGIN` HTTPS |
| Attribution du code de parrainage | Code unique généré pour chaque nouveau compte et attribué aux comptes existants par la migration 003 |

## Correction professionnelle de la page de connexion

| Point | Correction |
| --- | --- |
| Hauteur fixe et `overflow: hidden` coupaient le contenu et chevauchaient le pied de page | Suppression des hauteurs fixes et de `overflow: hidden` au profit de `height: auto` et `overflow: clip` horizontal ; défilement naturel du document ; pied de page toujours après le contenu |
| En-tête complet encombrant | Sur `connexion.html` et `inscription.html`, seule la barre utilitaire reste visible (boutons séparés, « Paiements non activés », panier) ; barre de recherche et navigation masquées |
| Panneau droit trop imposant et promesses non opérationnelles | Logo réduit, typographie et espacements adoucis ; retrait des allégations de suivi de commande et de récompenses ; textes sobres « espace client en cours de préparation » |
| Validation et champs | `pattern` email ou téléphone + `title`, `minlength="10"` sur le mot de passe, champs et boutons recentrés avec espacements généreux, aucun champ prérempli |
| Google et « Mot de passe oublié » | Bouton Google explicitement désactivé (`disabled`, `aria-disabled`, `title`) ; lien vers `mot-de-passe-oublie.html` qui explique honnêtement que la réinitialisation automatique n'est pas activée |
| Responsive | Formulaire prioritaire sur téléphone (avant le panneau sombre), grille une colonne sous 420 px, « Paiements non activés » conservé sur mobile, aucun débordement horizontal |
| Tests | `playwright.config.js` force `Cache-Control: no-cache` pour éviter les CSS périmés pendant les tests |

## Compactage de l’écran de connexion

| Ajustement | Détail |
| --- | --- |
| Bouton « ← Accueil » | Sorti du flux centré et placé en absolu en haut à gauche du panneau blanc (`top: 14px`, `left: 18px`), marge cohérente avec la mise en page |
| Espaces supérieurs | `padding-block` de la page ramené de 24 à 10 px, alignement des deux colonnes en haut (`align-items: flex-start`, retrait de `margin: auto`), en-tête du formulaire remonté |
| Formulaire | Espacements harmonisés (`gap: 9 px`, champs 40 px de hauteur minimale, marges réduites de façon mesurée) sans serrer l’interface |
| Panneau sombre | Bloc de présentation remonté (`padding-top: 38 px` au lieu du centrage vertical), hiérarchie typographique conservée |
| Desktop | Aucun défilement vertical à 1366×768 et 1920×1080 (`scroll = 0`), pied de page placé juste après le contenu |
| Position du bouton Accueil | Sorti du bloc de formulaire dans une barre `.auth-panel-bar` dédiée (`position: static`), centrage du formulaire indépendant (`delta = 0`), aucune position absolue ni marge négative |
| Cache CSS en développement | `Cache-Control: no-cache` hors production pour éviter qu'un ancien CSS décale le bouton après `git pull` ; `public, max-age=300` conservé en production |

## Rééquilibrage final de la connexion

| Ajustement | Détail |
| --- | --- |
| Bloc gauche | `.auth-white-inner` ancré en haut sous la barre Accueil (`margin: 2px auto auto`) : logo à 131 px au lieu de ~175 px ; « Pas encore de compte ? » à 549 px, entièrement visible sans défilement |
| Bloc droit | `padding-top: 76 px`, espacements verticaux réduits (h2 8 px, texte 14 px, tags sans marge basse) : logo à 174 px, équilibre gauche haut / droite bas, fond sombre inchangé |
| Bouton dupliqué | Suppression de `.auth-dark-btn` (« Créer un compte » à droite et « Se connecter » dans la vue inscription) et du CSS associé ; lien « Pas encore de compte ? Créer un compte » conservé en bas du formulaire |
| Contraste | `.auth-dark-panel .auth-brand-name` passé en blanc (`#ffffff`) avec « DEAL » or (`#e6a825`) au lieu du noir `#101010` illisible sur fond sombre |
| Google | Implémentation OAuth 2.1 + PKCE réelle et vérifiée ; désactivée tant que `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `CHINA_DEAL_ORIGIN` (HTTPS) ne sont pas fournis |
| Code de parrainage | Retrait du champ de saisie « Code parrain (facultatif) » : le code est attribué automatiquement à chaque nouveau compte côté serveur ; le lien `?parrain=CODE` rattache le filleul sans saisie manuelle |

Vérifications : 26 tests Node réussis (`npm test`), 19 parcours Chromium réussis (`npm run test:browser`), 0 vulnérabilité (`npm audit`).
