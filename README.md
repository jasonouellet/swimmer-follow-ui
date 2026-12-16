# swimmer-follow-ui

Interface utilisateur construite avec React, TypeScript et Vite.

## Prérequis

Node.js, npm et [mkcert](https://github.com/FiloSottile/mkcert) pour HTTPS local.

## HTTPS local et démarrage

Installez la CA locale de mkcert dans les magasins de confiance de votre machine, puis créez un certificat pour Vite :

```sh
mkcert -install
mkdir -p .certs
mkcert -cert-file .certs/localhost.pem -key-file .certs/localhost-key.pem localhost 127.0.0.1 ::1
chmod 600 .certs/localhost-key.pem
cp "$(mkcert -CAROOT)/rootCA.pem" .certs/rootCA.pem
npm install
npm run dev
```

Ouvrez l'adresse HTTPS affichée par Vite. Le backend doit lui aussi servir HTTPS avec un certificat valide pour son adresse ; consultez son README pour sa configuration. Ne copiez ni ne partagez jamais `rootCA-key.pem`.

Les variables de configuration et leurs valeurs par défaut figurent dans `.env.example`. Copiez ce fichier vers `.env` si vous souhaitez les modifier ; `.env` est exclu de Git. Les variables déjà définies dans le shell ont priorité.

Pour `npm run dev` et `npm run preview`, `DEV_TLS_CERT_FILE` et `DEV_TLS_KEY_FILE` remplacent les chemins du certificat et de la clé de Vite ; `API_TLS_CA_FILE` remplace `.certs/rootCA.pem`, la CA publique utilisée pour vérifier le certificat du backend. Le proxy conserve également les CA système de Node. Une CA absente ou un certificat invalide provoque une erreur : la vérification TLS n'est jamais désactivée. Le build de production ne nécessite pas ces fichiers.

## Scripts

- `npm run dev` : démarre le serveur de développement.
- `npm run build` : vérifie les types et produit le build de production.
- `npm run lint` : vérifie le code avec Oxlint.
- `npm run lint -- --fix` : corrige automatiquement les problèmes pris en charge par Oxlint.
- `npm run preview` : prévisualise le build de production.
- `node --test tests/*.test.ts tests/*.test.mjs` : exécute les tests (Node.js 22.18 ou plus récent).

## Utilisation

Le menu permet de naviguer entre la vue d'ensemble, la planification, les performances et le référentiel des standards. Le profil, les temps et les sélections restent disponibles en passant d'un espace à l'autre. Le bassin et le standard de comparaison peuvent être modifiés dans les espaces de planification et de performances.

Sélectionnez un nageur enregistré dans la liste déroulante accessible depuis chaque espace pour charger ses temps. Changer de nageur remplace immédiatement les modifications manuelles et les sélections courantes, sans confirmation. La sélection est commune à tous les espaces ; son âge de compétition est prérempli à titre indicatif avec l'année actuelle moins son année de naissance. Vérifiez cet âge et modifiez-le dans la vue d'ensemble selon les règles de la compétition. Vous pouvez aussi y choisir « Nouveau nageur » et saisir un profil manuellement. Les modifications manuelles sont conservées uniquement en mémoire et disparaissent au rechargement. Sélectionnez le bassin et le standard à comparer; aucun temps n'est converti d'un bassin à l'autre.

L'application tente d'abord l'API en lecture seule `/v1/swimmers`, `/v1/swimmers/{id}` et `/v1/swimmers/{id}/best-times`. Ces routes sont prévues mais ne sont pas encore implémentées par le service. En développement et en prévisualisation, Vite relaie ces requêtes vers `API_BASE_URL` (par défaut `https://localhost:8080`). Définissez cette variable avant `npm run dev` ou `npm run preview` pour utiliser une autre adresse HTTPS. Pour un hébergement de production, configurez le serveur HTTPS afin de relayer les routes `/v1/swimmers` vers l'API en vérifiant son certificat TLS.

Si l'API est indisponible ou renvoie des données invalides, l'interface signale l'échec et tente les fichiers locaux existants. Un identifiant non numérique de l'API n'a pas d'équivalent local automatique. Les métadonnées signalent les données incomplètes ou non vérifiées et la période de couverture ; une catégorie inconnue doit être choisie manuellement. Les temps de passage retenus par l'API sont signalés à côté du temps concerné, avec l'épreuve d'origine si elle est connue ; leur admissibilité doit être vérifiée. Les épreuves non prises en charge et les temps non représentables au centième sont signalés et exclus des comparaisons. La synchronisation Swimrankings reste locale.

La sélection de l'Omnium ou des Essais senior/junior propose le bassin de 50 m ; l'Omnium reste aussi disponible en 25 m. Les Essais USport utilisent le 25 m. Les bassins incompatibles avec les Essais sont désactivés, y compris dans la vue d'ensemble lorsque le standard de comparaison est partagé.

Le référentiel des standards est disponible même sans nageur. Le chargement d'un nageur préremplit sa catégorie et son âge indicatif. Si cet âge ne peut être calculé, les champs d'âge sont vidés ; la saisie d'un âge de compétition valide préremplit ensuite l'âge du référentiel. Ses filtres restent modifiables indépendamment du profil et de l'analyse ; les comparaisons utilisent la catégorie et l'âge de compétition du profil, ainsi que le bassin et le standard choisis pour l'analyse.

Avec un âge de compétition valide, le référentiel propose le niveau le plus élevé atteint au moins une fois dans le bassin de son filtre, selon les meilleurs temps disponibles et la catégorie du profil. L'ordre est Mini Coupe, Coupe Espoir, Championnat québécois, Coupe du Québec B, Coupe du Québec A, Omnium canadien et Essais senior. Les archives, bonus, Essais junior, USport et les normes sans temps chiffré sont exclus. Sans standard atteint ou sans âge valide, le choix actuel est conservé. Le standard proposé peut être modifié librement.

Le bilan global affiche les standards atteints et le prochain temps à atteindre pour chaque épreuve saisie. Il compare les temps chiffrés de la Mini Coupe, de la Coupe Espoir, du Championnat québécois, de la Coupe du Québec, de l'Omnium et des Essais senior. Les archives régionales, les épreuves bonus et les normes Essais junior et USport en sont exclues, mais restent accessibles individuellement dans le sélecteur.

Pour préparer une compétition, choisissez son standard et son bassin : les épreuves sont classées par amélioration croissante, calculée comme le temps à gagner divisé par le meilleur temps. Les standards déjà atteints demandent 0 % d'amélioration ; les épreuves sans comparaison chiffrée apparaissent en dernier. Cochez les épreuves à cibler; chaque sélection est propre au standard et au bassin et reste en mémoire uniquement jusqu'au rechargement.

Le détail de chaque épreuve indique la date du meilleur temps et son ancienneté en jours civils. Une date peut aussi être saisie facultativement pour un temps manuel ; si elle manque, elle est indiquée comme non disponible.

### Synchronisation locale Swimrankings

Installez Chromium une fois avec `npx playwright install chromium` (ainsi que ses dépendances système si nécessaire). Démarrez ensuite l'application avec `npm run dev`, saisissez l'identifiant Swimrankings et cliquez sur « Synchroniser ». Les données sont enregistrées dans `data/nageurs/<id>.json` par défaut et ajoutées à la liste déroulante. `SWIMMER_DATA_DIR` permet de choisir un autre répertoire, en chemin absolu, relatif à la racine du projet ou commençant par `~/` ; il doit être situé hors du projet ou dans `data/nageurs`. Redémarrez Vite après modification. Utilisez « Actualiser la liste » après avoir ajouté un fichier manuellement. Vous pouvez aussi saisir un identifiant puis cliquer sur « Charger ». Le fichier contient les données synchronisées, pas les modifications manuelles ni la sélection de compétition.

Le service de synchronisation est réservé à la machine locale, lors de `npm run dev` ou `npm run preview`. Les fichiers ne sont pas servis directement par Vite, mais restent accessibles via cette API locale : elle n'est pas authentifiée et ne convient pas à un hébergement public. Ne créez pas de liens symboliques vers ces données dans les fichiers publics ou le code de l'application. Le répertoire par défaut est exclu de Git ; pour un répertoire externe, vérifiez aussi son exclusion de tout autre dépôt et protégez ses permissions. Les fichiers contiennent des données personnelles : protégez l'accès à la machine et ne les partagez pas sans autorisation.

Un fichier importé peut contenir uniquement les résultats d'une saison ; dans ce cas, l'interface l'indique, car ses meilleurs temps ne sont pas nécessairement les records à vie.

Le [schéma des données de nageur](data/schema-nageur.md) décrit le format à utiliser pour les prochaines conversions.

Swimrankings peut bloquer le navigateur automatisé, demander une connexion ou modifier sa page. En cas d'échec, l'interface affiche une erreur et le dernier fichier enregistré reste intact. Sur une machine avec affichage, lancez `SWIMRANKINGS_HEADED=1 npm run dev` pour ouvrir le navigateur et terminer vous-même toute vérification demandée. Cette variable doit être définie dans le shell, pas dans `.env`. Aucun contournement de la vérification n'est effectué.

### Export JSON Swimrankings

Un outil en ligne de commande ouvre la page des meilleurs temps avec un navigateur Playwright standard et émet un JSON sur la sortie standard.

```sh
npx playwright install chromium
node scripts/import-swimrankings.mjs 5799280 > nageur.json
```

Le site peut demander une vérification de sécurité ou une connexion. Si l'accès est bloqué en mode sans interface, lancez la commande suivante sur une machine disposant d'un affichage, puis terminez vous-même la vérification dans le navigateur :

```sh
node scripts/import-swimrankings.mjs 5799280 --headed > nageur.json
```

En cas d'erreur, la commande affiche un message sur la sortie d'erreur et retourne un code non nul. Supprimez le fichier de sortie vide ou incomplet avant de réessayer. L'export inclut le nom, l'année de naissance, la catégorie et les résultats publics : évitez de commettre ces données personnelles. Les épreuves « Lap » sont conservées comme temps de passage (`split: true`, `event: null`), sans les confondre avec des épreuves individuelles.

Les standards sont issus des fichiers JSON du dossier `data`. Les standards régionaux 2019–2020 sont historiques. Un temps atteint ne garantit pas l'admissibilité à une compétition : vérifiez les règlements, les dates de validité, les catégories d'âge et les autres conditions auprès de l'organisateur.
