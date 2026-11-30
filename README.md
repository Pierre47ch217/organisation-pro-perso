# Organisation pro / perso

Petite application web personnelle pour répartir ses **tâches** et son **temps** entre **pro** et **perso**, et voir comment une semaine ou un mois se répartit :

- **en amont**, avec le temps prévu ;
- **a posteriori**, avec le temps réellement passé (saisi ou mesuré au chrono).

Application **statique** (HTML, CSS, JavaScript sans framework ni dépendance), hébergeable sur **GitHub Pages**. Les données restent dans votre navigateur.

## Fonctionnalités

### To-do
- Vue **Jour** (tâches du jour + colonne « à caser cette semaine ») ou **Semaine** (lundi → dimanche + « sans jour précis »).
- Navigation précédent / suivant / aujourd'hui, filtre **Tout / Pro / Perso**.
- Formulaire de tâche : intitulé, catégorie, date ou « pas de jour précis », heure de début, temps prévu, temps passé, notes, terminée.
  Les durées acceptent `45`, `1h30`, `1:30`, `1,5h`, `2h`.
- Bouton **+ Ajouter** dans chaque colonne (date pré-remplie).
- **Glisser-déposer** une tâche d'une colonne à l'autre pour changer son jour.
- **Chrono** ▶ / ■ : un seul à la fois, il continue après un rechargement de la page.
- Code couleur constant : **bleu = pro**, **orange = perso**.

### Planifier dans l'agenda Apple
- Bouton **📅 Planifier** sur chaque tâche : génère un fichier `.ics` (format standard lu par Calendrier sur iPhone et Mac).
- Durée = temps prévu (60 min par défaut), titre préfixé `[Pro]` / `[Perso]`, notes en description, rappel 10 min avant.
- Si la tâche n'a pas de jour ou d'heure, le formulaire s'ouvre pour les compléter, puis l'événement est généré.
- L'identifiant de l'événement (UID) est dérivé de celui de la tâche et le numéro de version (SEQUENCE) augmente à chaque envoi : Calendrier peut ainsi reconnaître l'événement et le mettre à jour au lieu de le dupliquer (ce n'est pas garanti, voir les limites).

### Tableau de bord
- Période **Semaine** ou **Mois**, avec navigation.
- Indicateurs : temps prévu, temps réalisé, écart réalisé / prévu, tâches terminées, chacun détaillé pro / perso.
- **Répartition pro / perso** : une barre pour le prévu, une pour le réalisé.
- **Graphique de charge** (par jour en vue semaine, par semaine en vue mois) : barre pâle = prévu, barre pleine = réalisé, empilées pro / perso.
- Tableau détaillé avec ligne de total.

### Sauvegarde
- **Exporter** télécharge un fichier JSON avec toutes les tâches.
- **Importer** recharge ce fichier, au choix en **fusionnant** (les tâches de même identifiant sont remplacées) ou en **remplaçant** tout.
  Utile pour sauvegarder, ou pour passer d'un appareil à l'autre.

## Règles de calcul

- Une tâche **datée** compte dans la période qui contient sa date.
- Une tâche **sans jour précis** compte dans sa semaine. En vue mois, elle compte dans le mois qui contient le **jeudi** de cette semaine (règle des semaines ISO). Exemple : une tâche « à caser » la semaine du lundi 29 décembre 2025 compte en janvier 2026.
- En vue mois, le graphique a une barre par semaine qui touche le mois. Les tâches datées sont rangées dans la semaine de leur date, en ne comptant que les jours du mois.
- Le **temps réalisé** inclut le chrono en cours (actualisé toutes les 30 s sur le tableau de bord).
- Écart = réalisé − prévu (négatif : moins de temps que prévu).

## Où sont mes données ?

Dans le **localStorage** du navigateur, sous la clé `orga-pro-perso.v1` (préférences d'affichage : `orga-pro-perso.ui`). Rien n'est envoyé sur un serveur.

Conséquences :
- les données sont propres à **un navigateur sur un appareil** : l'iPhone et l'ordinateur ne partagent rien ; passez par Exporter / Importer ;
- vider les données du site efface les tâches : **exportez régulièrement**. Safari peut aussi effacer les données d'un site non visité pendant 7 jours. Ajouter l'application à l'écran d'accueil limite ce risque.

## Utilisation en local

Ouvrez simplement `index.html` dans un navigateur. Aucune installation n'est nécessaire.

## Déploiement sur GitHub Pages

1. Poussez les fichiers sur la branche `main` du dépôt (voir les commandes plus bas).
2. Sur GitHub : **Settings → Pages**.
3. Dans **Build and deployment**, choisissez **Source : Deploy from a branch**, puis **Branch : `main`**, dossier **`/ (root)`**, et cliquez sur **Save**.
4. Attendez une à deux minutes. L'adresse s'affiche en haut de la page, sous la forme `https://<utilisateur>.github.io/organisation-pro-perso/`.
5. Sur iPhone : ouvrez l'adresse dans **Safari**, puis **Partager → Sur l'écran d'accueil**.

> GitHub Pages sur un dépôt **privé** demande un abonnement payant (GitHub Pro ou équivalent). Avec un compte gratuit, passez le dépôt en public (**Settings → General → Danger Zone → Change visibility**). Le code devient alors visible, mais pas vos données, qui restent dans votre navigateur.

```bash
git clone https://github.com/<utilisateur>/organisation-pro-perso.git
cd organisation-pro-perso
# … modifications …
git add .
git commit -m "Ma modification"
git push origin main
```

## Agenda Apple : fonctionnement et limites

Une application statique ne peut pas écrire directement dans iCloud Calendrier. Elle génère donc un fichier `.ics` que l'appareil ouvre :

- **Mac / PC** : le fichier est téléchargé ; ouvrez-le (double-clic) pour l'ajouter à Calendrier.
- **iPhone / iPad (Safari)** : Safari ignore les téléchargements déclenchés automatiquement par le code (constaté : rien ne se passe). L'application ouvre donc une petite fenêtre avec de vrais liens, touchés par l'utilisateur :
  1. **Ajouter au Calendrier** : URL `data:text/calendar`, que Safari devrait reconnaître comme une invitation et afficher avec **Ajouter** ;
  2. **Essayer autrement** : le même événement servi par une URL *blob* de type `text/calendar` ;
  3. **Télécharger le fichier .ics** : le fichier arrive dans Fichiers, d'où on peut l'ajouter en le touchant.

Limites connues :
- Cela fonctionne dans **Safari**. Dans un navigateur intégré à une autre app (lien ouvert depuis Messages, Gmail, etc.), et parfois dans Chrome pour iOS, l'ouverture peut échouer : ouvrez l'application dans Safari.
- Si le fichier arrive malgré tout dans **Fichiers**, touchez-le : l'aperçu propose d'ajouter l'événement.
- **Mise à jour plutôt que doublon** : l'UID stable permet à Calendrier de reconnaître l'événement, mais selon la version d'iOS ou de macOS, il peut proposer de l'ajouter à nouveau. Supprimez alors l'ancien.
- Les heures sont écrites en **heure locale « flottante »** : l'événement est placé à l'heure indiquée dans le fuseau de l'appareil qui l'importe.

## Structure du code

| Fichier | Rôle |
|---|---|
| `index.html` | Squelette : en-tête, vue To-do, vue Tableau de bord, formulaire (`<dialog>`), boîte d'import |
| `style.css` | Couleurs en variables (clair / sombre automatique), grilles responsives, graphiques en CSS |
| `app.js` | Logique, en 11 sections commentées : dates, stockage, modèle, chrono, .ics, to-do, formulaire, tableau de bord, export / import, démarrage |

Format d'une tâche :

```js
{
  id: string,
  title: string,
  cat: 'pro' | 'perso',
  date: 'YYYY-MM-DD' | null,   // null = rangée dans la semaine, sans jour précis
  week: 'YYYY-MM-DD',          // lundi de la semaine concernée
  time: 'HH:MM' | null,        // heure de début (agenda)
  planned: number,             // minutes prévues
  spent: number,               // minutes passées
  timerStart: number | null,   // timestamp si un chrono tourne
  notes: string,
  done: boolean,
  created: number
}
```

Les données sont enregistrées sous la forme `{ version, tasks, settings }`. `settings` est vide pour l'instant ; il est prévu pour les évolutions ci-dessous. Toute tâche chargée ou importée passe par `normalizeTask()`, qui la valide.

## Évolutions envisagées

- Capacité horaire cible par jour (ex. 8 h pro, 2 h perso) avec alerte de surcharge (à stocker dans `settings`, à comparer dans `periodBuckets()`).
- Tâches récurrentes.
- Synchronisation entre appareils.
- Import d'un agenda (`.ics`).
- Synchronisation directe avec iCloud Calendrier (CalDAV), qui demanderait un petit serveur.
