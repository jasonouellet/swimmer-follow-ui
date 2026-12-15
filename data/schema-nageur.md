# Données d'un nageur Swimrankings

Chaque profil est enregistré dans `data/nageurs/<athleteId>.json`. L'identifiant
du nom de fichier doit correspondre à `athleteId`. Ces fichiers contiennent des
données personnelles et sont exclus de Git.

## Structure pour une conversion

```json
{
  "schemaVersion": 1,
  "source": "https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=123&athletePage=PBEST",
  "athleteId": "123",
  "athlete": {
    "name": "EXEMPLE, Camille",
    "birthYear": 2012,
    "sex": "femmes"
  },
  "period": "alltime",
  "performances": [
    {
      "event": "100m libre",
      "sourceEvent": "100m Libre",
      "split": false,
      "course": "25m",
      "time": "1:09.40",
      "points": 372,
      "date": "2026-11-08",
      "city": "Ville",
      "meet": "Compétition",
      "resultUrl": "https://www.swimrankings.net/index.php?page=resultDetail&id=123"
    }
  ],
  "syncedAt": "2026-12-14T12:00:00.000Z",
  "importMethod": "html-pasted"
}
```

### Profil

- `schemaVersion` : entier `1`.
- `source` : URL du profil Swimrankings et de son onglet de meilleurs temps.
- `athleteId` : identifiant numérique sous forme de chaîne.
- `athlete` : nom, année de naissance entière et catégorie `femmes` ou `hommes`.
- `period` : `alltime` pour les meilleurs temps à vie ; `season:AAAA` pour une
  seule saison. Vérifier la période sélectionnée dans la page : ne pas désigner
  comme records à vie des résultats limités à une saison.
- `syncedAt` : date et heure de synchronisation ou de conversion, en ISO 8601.
  Ce champ est requis par l'application.
- `importMethod` : facultatif ; `html-pasted` pour un import manuel de HTML.

### Performances

Conserver une entrée par ligne du tableau source, sans convertir les temps
entre bassins. Les entrées contiennent :

- `event` : distance et nage normalisée, par exemple `100m libre`, `200m dos`,
  `100m brasse`, `50m papillon` ou `200m QNI` ; `null` pour un passage.
- `sourceEvent` : libellé original de l'épreuve, y compris `Lap` le cas échéant.
- `split` : `true` pour un temps de passage (`Lap`), sinon `false`. Les passages
  ont `event: null` et ne sont pas comparés aux épreuves individuelles.
- `course` : `25m` ou `50m`.
- `time` : chaîne sans conversion, par exemple `32.22` ou `1:09.40`.
- `points` : entier ou `null` si le tableau affiche `-`.
- `date` : date du résultat au format `AAAA-MM-JJ`.
- `city` : ville indiquée dans le tableau.
- `meet` : nom complet de la compétition, utiliser l'attribut `title` du lien
  si le texte affiché est tronqué.
- `resultUrl` : URL absolue du détail du résultat.

Le libellé source `4 nages` ou `Medley` devient `QNI` ; `Libre` ou `Freestyle`
devient `libre`, `Dos` ou `Backstroke` devient `dos`, `Brasse` ou
`Breaststroke` devient `brasse`, et `Papillon` ou `Butterfly` devient `papillon`.
Les épreuves non prises en charge par l'interface restent dans le fichier, mais
ne sont pas comparées. Vérifier les dates, les liens, le nombre de lignes et le
chargement du profil dans l'application après chaque conversion.
