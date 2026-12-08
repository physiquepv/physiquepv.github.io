# Emploi du temps L2 MIASHS — UVSQ

Page statique (GitHub Pages) qui affiche **l'emploi du temps officiel** du groupe
`S3MIASHS` de l'UVSQ, récupéré automatiquement depuis **edt.uvsq.fr** (CELCAT) —
donc toujours à la bonne date, avec les **annulations et absences de professeurs**.

## Comment ça marche

```
edt.uvsq.fr (CELCAT)
        │  /LdapLogin + POST /Home/GetCalendarData   ← CORS + session LDAP UVSQ
        ▼
.github/workflows/edt-sync.yml          4 créneaux/h décalés (lun–sam) + dim + 2×/jour
        │  scripts/sync-edt.mjs ──▶ scripts/edt-changes.mjs
        │  (session LDAP chiffrée via secrets GitHub, extraction des enseignants, diff)
        ▼
data/edt.json                           planning du groupe + journal des `changes`
        │  fetch same-origin (au chargement + au retour sur l'onglet)
        ▼
index.html                              filtrage du TD, bandeau « ce qui a changé »,
                                        badges sur les cours, impression
```

1. **GitHub Actions** ouvre une session sur `edt.uvsq.fr/LdapLogin` à l'aide des
   secrets chiffrés `CELCAT_USERNAME` et `CELCAT_PASSWORD` (depuis octobre 2026,
   l'UVSQ bloque l'accès anonyme à CELCAT), interroge le groupe `S3MIASHS` (ainsi
   que `S4MIASHS` sur les semaines de charnière de janvier), extrait le nom des
   enseignants dans un champ structuré `teacher` (« Prénom NOM », affiché sur
   chaque carte, et au moment de l'impression) — les lignes nominatives sont
   retirées du texte des descriptions avant publication — et écrit le planning dans
   `data/edt.json`. Au passage, chaque séance est comparée à la version déjà
   publiée : annulation (« prof absent »), nouveau cours, cours retiré, salle ou
   horaire modifiés sont consignés dans `changes`, et le commit de synchro les
   annonce en clair.
2. La page lit ce fichier sans demander aucune connexion aux étudiants, garde les
   cours de la promo et du **TD choisi** (TD 1 ou TD 2, mémorisé dans le
   navigateur ; `tdGroup` est seulement le défaut), **signale en clair ce qui a
   changé** (bandeau en haut de page, cloche avec le nombre de changements,
   badges sur les cartes concernées), affiche tout de suite la semaine du jour, et
   se resynchronise discrètement quand on revient sur un onglet laissé ouvert ou
   qu'on retrouve du réseau.
3. Si le fichier est indisponible, la page tente un appel direct (puis via des
   proxys publics) ; en dernier recours seulement, elle affiche l'emploi du temps
   de secours codé en dur, sans statut global à l'écran.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Tout le site : styles, données de secours et logique. La section `CORE-START … CORE-END` contient le noyau testable (parsing CELCAT, filtrage du TD choisi, fusion). |
| `edt.config.json` | **Configuration** : groupe CELCAT, TD de l'étudiant, semestre, paramètres d'appel et `courseLinks` (pages eCampus des matières). |
| `scripts/sync-edt.mjs` | Récupère CELCAT et écrit `data/edt.json` (uniquement si le planning a changé). `--summary` / `--summary-subject` produisent le résumé lisible des changements. |
| `scripts/edt-changes.mjs` | Compare deux versions du planning et décrit chaque changement (il réutilise le noyau de `index.html`, donc un cours est décrit exactement comme la page l'affiche). |
| `.github/workflows/edt-sync.yml` | Synchro automatique (4 créneaux/h décalés lun–sam, horaire le dimanche + 2×/jour) et manuelle. |
| `.github/workflows/edt-tests.yml` | Lance les tests à chaque modification. |
| `data/edt.json` | Planning brut publié (mis à jour par le workflow). |
| `tests/` | Tests du noyau, des changements (détection + affichage), de la synchro, du rendu complet (jsdom) et du mode hors-ligne. |

## Configuration

Tout se règle dans `edt.config.json` (la page lit ce fichier au chargement) :

```json
{
  "group": "S3MIASHS",        // identifiant CELCAT (fid0= dans l'URL)
  "tdGroup": "S3MIASHS TD 2", // TD de l'étudiant : garde la promo + ce TD
  "label": "L2 MIASHS — Semestre 3",
  "semester": { "start": "2026-09-14", "end": "2026-12-19" }
}
```

### Pourquoi le planning ne s'arrête plus fin décembre

Avant, trois endroits codaient en dur « semestre S3, du 14 septembre au
19 décembre » : la liste des semaines, l'impression et la synchro. Résultat, la
navigation butait sur la semaine du 19 décembre et janvier n'existait pas.

Maintenant :

- `edt.config.json` décrit une **liste de semestres** (`semesters`) — S3 en
  automne, S4 à partir du 4 janvier (groupe `S4MIASHS`) — et la synchro choisit
  toute seule le semestre correspondant à la date du jour ;
- `data/edt.json` publie cette liste (`semesters`) et le semestre courant ;
- la page suit `data/edt.json` : **toutes les semaines publiées sont
  navigables, même vides** — la navigation va donc jusqu'à la dernière semaine
  connue de la fenêtre CELCAT (janvier compris), au lieu de s'arrêter à la
  dernière semaine contenant des cours ; une semaine publiée mais vide affiche
  « Aucun cours au planning officiel », et l'option de TD garde le numéro
  choisi en changeant de semestre (`S3MIASHS TD 2` → `S4MIASHS TD 2`) ;
- la synchro glissante (4 créneaux/h du lundi au samedi, chaque heure le
  dimanche) rafraîchit la fenêtre autour du jour **plus les dernières semaines
  de la fenêtre du semestre** (`weeksTail`, 4 par défaut) : les rattrapages,
  cours du samedi et cours de janvier publiés par l'université apparaissent donc
  sur le site automatiquement, sans attendre le prochain rechargement complet ;
- les `schedule` de GitHub Actions étant best-effort (créneaux retardés ou
  dropés silencieusement sous charge, surtout aux heures rondes — d'où les
  minutes décalées 7/22/37/52), la synchro mesure l'écart avec sa dernière
  exécution réussie et publie un avertissement **Planning UVSQ en retard**
  dans le run dès que le premier créneau non servi dépasse 3 h : un trou ne
  laisse plus jamais un planning périmé (cours retiré encore affiché…) sans
  signal ;
- une semaine pas encore publiée est annoncée « Pas encore publié » — aucune
  vacance n'est inventée ;
- l'impression découpe autant de pages A4 que nécessaire (12 semaines par page).

Pour changer de groupe ou de semestre : modifier ce fichier, puis lancer
**Actions → « Sync emploi du temps UVSQ » → Run workflow** (case « recharger tout
le semestre » cochée). Les paramètres d'URL `?group=…&td=…` permettent de tester
sans rien modifier (`index.html?group=S3MIASHS`).

## Une seule vue, sans défilement de page

L'interface est verrouillée sur la hauteur de l'écran (`100dvh`) : la barre
d'outils, les onglets et la semaine restent toujours visibles, il n'y a plus
jamais à faire défiler la page vers le haut ou vers le bas.

- **Ordinateur** : les cinq colonnes se partagent la hauteur disponible. Les
  cours sont placés en **pourcentage** de la journée 08:00 → 19:00 (plus aucune
  hauteur fixe en pixels) : la journée entière tient dans l'écran, que la fenêtre
  fasse 600 px ou 1 400 px de haut. Deux cours qui se chevauchent s'affichent
  côte à côte au lieu de se superposer. **Si CELCAT publie un cours le samedi**,
  une sixième colonne « Samedi » apparaît automatiquement pour cette semaine ;
  elle disparaît si le créneau est retiré. Aucun samedi vide n'est inventé.
- **Mobile** : un seul jour à la fois, choisi par les onglets ; seule la zone du
  jour défile, jamais la page. L'onglet **Sam** n'apparaît que lorsque le samedi
  contient un cours officiel (y compris une annulation ponctuelle).
- **Repères horaires** resserrés automatiquement sur les écrans très bas, et
  cartes qui s'allègent (titre + horaire) pour les créneaux courts.

## Une interface de produit, pas de prototype

Feuille de style unique (les anciens blocs empilés ont été fusionnés), icônes
SVG inline partout (plus aucun emoji dans les boutons), typographie Inter,
couleurs et rayons cohérents, états hover/actif/focus discrets inspirés des
outils type Linear / Vercel :

- barre d'outils : navigation segmentée `‹ Aujourd'hui ›`, cloche de
  changements, menu `⋯` ancré sous son bouton ;
- menu : groupe de TD, thème clair/sombre, impression ;
- dialogues d'import et de confirmation avec de vrais boutons (Annuler /
  Importer / Supprimer) ;
- sur mobile, un **double-tap sur un contrôle ne zoome plus** la page
  (`touch-action:manipulation` sur les boutons — iOS ignore `user-scalable=no`) ;
- le **mode sombre** reçoit un fond **étoilé discret** : deux couches d'étoiles
  en `body::before`/`body::after` (scintillement lent, coupé par
  `prefers-reduced-motion`, jamais imprimé) ;
- le rendu papier (`@media print`) reste un tableau A4 paysage, inchangé ;
- une **barre en bas de page** `‹ jour ›` avance ou recule d'un jour à la fois.

## Un clic sur une matière ouvre son cours eCampus

Toute la carte d'un cours officiel est un lien : un clic (ou `Entrée` au clavier)
ouvre la page du cours sur **eCampus** dans un **nouvel onglet**, ce qui garde
l'emploi du temps ouvert. Les titres restent cliquables dans le PDF d'impression.

| Matière | Famille | Page eCampus |
| --- | --- | --- |
| Sociologie : démographie | `socio` | `https://ecampus.paris-saclay.fr/course/view.php?id=229297` |
| Analyse 2 & Algèbre linéaire 2 | `maths` | `https://ecampus.paris-saclay.fr/course/view.php?id=230833` |
| Anglais UE2 | `anglais` | `https://ecampus.paris-saclay.fr/course/view.php?id=230269` |
| Initiation aux bases de données / SQL | `info` | `https://ecampus.paris-saclay.fr/course/view.php?id=231179` |
| Macroéconomie 2 | `macro` | `https://ecampus.paris-saclay.fr/course/view.php?id=230499` |
| Microéconomie 2 | `micro` | `https://ecampus.paris-saclay.fr/course/view.php?id=229574` |

Le rapprochement se fait sur la **famille** déjà utilisée pour les couleurs du
planning : un cours dont le titre change (« Initiation aux bases de données » →
« Initiation bases de données ») garde donc son lien. Les URL se corrigent dans
`edt.config.json` (`courseLinks`) sans toucher à `index.html` ; seules les URL du
domaine officiel sont acceptées. Un événement personnel n'est jamais un lien.

**L'appui long ne supprime plus une matière** : c'était le seul moyen de retirer
un cours et il entrait en conflit avec le clic. Les cours officiels ne sont plus
modifiables ; seuls les événements personnels se suppriment encore (croix `×` sur
la carte, ou appui long sur mobile). Les éventuelles règles de matières masquées
mémorisées par une ancienne version sont effacées au chargement.

## Navigation jour par jour

Les boutons `‹` / `›` en bas de page avancent d'un **vrai jour de calendrier** :
de lundi on va à mardi avec `›`, et à **dimanche** avec `‹` (le week-end de la
semaine précédente) ; de vendredi on passe à samedi, de dimanche à lundi, en
changeant automatiquement de semaine publiée. Le libellé central rappelle la date
et ramène à aujourd'hui d'un clic.

- Sur téléphone, un seul jour est affiché : les boutons font défiler les jours.
- Sur ordinateur, les cinq colonnes restent visibles et le jour concerné est mis
  en évidence ; les flèches `‹ ›` du haut et les balayages continuent de changer
  de **semaine**. Un samedi de cours rejoint la grille comme sixième colonne.
- Le **week-end sans cours officiel** n'a pas de colonne dans la semaine : il
  s'affiche seul, en pleine largeur, avec les éventuels événements personnels de
  la journée. Le calendrier, l'impression et le jour ouvert au démarrage suivent
  la même règle : un samedi publié est sélectionnable et visible comme un jour
  de cours à part entière.
- Les boutons se désactivent aux bornes des semaines publiées (dimanche qui
  précède la première → dimanche de la dernière).
- Au clavier : `←` / `→` changent de semaine, `Maj + ←` / `Maj + →` changent de
  jour.

## Dates d'examen : en rouge, et un bouton « Examens »

Les épreuves publiées par l'université (catégorie CELCAT « Examen Session 1 »,
« Examen de rattrapage », « Partiel »…) sont mises en avant partout où l'on
cherche une date :

- **Dans le calendrier** (bouton du titre de la semaine, ou `C` au clavier) : les
  jours d'examen sont des **boutons rouges** avec la pastille `EXAM` ; l'info-bulle
  donne la matière et l'horaire, et le résumé du mois annonce le nombre de jours
  d'examen. La barre des mois porte une pastille rouge sur chaque mois concerné.
- **Bouton « Examens »** de la barre d'outils (icône seule sur téléphone), avec le
  nombre d'épreuves à venir : il ouvre la liste précise des examens — date,
  horaire, matière, salle, compte à rebours — et un clic sur une ligne ouvre la
  journée dans le planning. « Dans le calendrier » ouvre le mois du prochain
  examen.

Quand CELCAT ajoute un module générique (« EXAMEN L2 SESSION 1 ») devant la
matière, c'est la vraie matière qui est affichée. Le **contrôle continu** n'est
pas compté comme un examen : la détection se règle à un seul endroit dans
`index.html` (`EXAM_TYPE_RE`, section `CORE-START`). Une épreuve annulée reste
listée, barrée, et son jour n'est pas marqué en rouge.

## Ce que le navigateur retient

Tout est stocké uniquement dans le navigateur (`localStorage`), aucun serveur ne
connaît vos choix : thème clair/sombre, groupe de TD, événements personnels,
changements déjà marqués « Vu », cache du planning et **dernier jour consulté**
(rouvert s'il appartient à la semaine en cours). Pas de compte, donc rien à
saisir à chaque visite sur ce site.

En revanche, **l'authentification eCampus ne peut pas être retenue par cette
page** : `ecampus.paris-saclay.fr` est un Moodle protégé par le SSO de
l'université, et une page statique GitHub Pages ne peut ni se connecter à votre
place, ni stocker un mot de passe (ce serait d'ailleurs dangereux). C'est le
cookie de session du navigateur qui décide : cochez « **Se souvenir de moi** /
rester connecté » sur la page de connexion de l'université, n'utilisez pas la
navigation privée et autorisez les cookies pour `ecampus.paris-saclay.fr`.
Une fois la session ouverte, tous les liens du planning s'ouvrent directement sur
le cours, dans un nouvel onglet, sans nouvelle saisie.

## Chaque changement est signalé, clairement

Un changement, c'est tout ce qui diffère entre le planning publié par
l'université et la version précédente de `data/edt.json` :

| Changement | Détecté quand | Affiché comme |
| --- | --- | --- |
| 🚫 **Cours annulé** (professeur absent, séance supprimée) | créneau publié en catégorie `Annulation` (fond `#333333`) ou `#ff0000` | bandeau + carte rouge barrée « ANNULÉ » |
| ↩️ **Séance rétablie** | un créneau annulé redevient normal | bandeau + badge « Rétabli » |
| 🆕 **Nouveau cours** | séance absente de la version précédente | bandeau + badge « Nouveau » |
| ❌ **Cours retiré** | séance présente avant, disparue du flux CELCAT | bandeau + carte « Retiré du planning » |
| 🕘 **Horaire modifié** | l'heure de début ou de fin a changé | bandeau + badge « Horaire » et rappel de l'ancien créneau |
| 🚪 **Salle changée** | la salle a changé | bandeau + badge « Salle » et rappel de l'ancienne salle |
| ✏️ **Cours modifié** | le type a changé (TD → CM…) | bandeau + badge « Modifié » |

Comment l'information arrive à l'étudiant :

1. **Bandeau en haut de page** : « N changements au planning », suivi du résumé
   (« 1 annulation, 1 nouveau cours, 1 changement de salle… ») et de la liste
   détaillée — jour, horaire, matière, salle, et l'ancienne valeur pour les
   déplacements. Il s'ouvre tout seul tant qu'il n'a pas été marqué comme vu.
2. **Cloche dans la barre d'outils** : nombre de changements connus ; elle
   rouvre le détail après un clic sur « Vu » (le bandeau ne revient que s'il y a
   du nouveau).
3. **Badges sur les cartes** du planning, **puce 🔔 par journée** concernée, et
   mention dans l'**impression** (« NOUVEAU », « SALLE »… avec compteur en tête
   de page).
4. **Un clic sur un changement** amène à la semaine et à la carte concernées, et
   les met en évidence.
5. **Résumé du workflow et message de commit** : chaque synchro qui publie un
   planning modifié écrit « chore(edt): planning synchronisé — 2 annulations,
   1 nouveau cours » et le tableau des changements dans le résumé de l'exécution
   (onglet Actions).

Garde-fous (détaillés par `npm run test:changes`) :

- **Le site officiel fait foi** : une séance absente de edt.uvsq.fr n'est pas
  réinventée ; elle est signalée comme *retirée*, pas « à vérifier ».
- **Créneaux suspendus** : un créneau annulé *chaque semaine* (ex. le TD
  d'anglais du mardi 13:50 du TD 02) n'est pas une information : il est masqué et
  ne déclenche aucune alerte (même détection que la page, via
  `findRecurringCancellations`).
- **Pas de faux « tout est nouveau »** : une semaine jamais vue auparavant n'est
  pas comparée, sinon tout son planning paraîtrait nouveau.
- **Un seul message par changement** : le journal est dédoublonné par clé
  (type + date + heure + matière). Un changement revu plus tard redevient une
  information récente, mais n'est jamais listé deux fois.

## Mise en place (une seule fois)

1. **Secrets UVSQ pour CELCAT** (**Settings → Secrets and variables → Actions → New repository secret**) :
   depuis le 12 octobre 2026, `edt.uvsq.fr` redirige vers `/LdapLogin` et renvoie
   une réponse vide aux requêtes anonymes. Ajoutez deux secrets sur le dépôt :
   - **`CELCAT_USERNAME`** : votre identifiant ENT UVSQ (numéro étudiant, ex. `22501234`, **sans** `@etu.uvsq.fr`) ;
   - **`CELCAT_PASSWORD`** : votre mot de passe ENT UVSQ.
   *(Ces secrets restent chiffrés dans GitHub Actions : ils ne sont jamais exposés dans le site ni dans `data/edt.json`, et une protection anti-blocage coupe automatiquement les tentatives répétées pendant 6 h si le mot de passe expire.)*
2. **Settings → Actions → General → Workflow permissions** :
   sélectionner **Read and write permissions** (le workflow doit pouvoir
   committer `data/edt.json`).
3. Pages : *Deploy from a branch* → `main` / `/ (root)` (déjà en place).
4. Lancer **Actions → « Sync emploi du temps UVSQ » → Run workflow** pour mettre
   immédiatement à jour `data/edt.json` (ensuite, la tâche tourne toute seule
   4×/h du lundi au samedi, chaque heure le dimanche, avec deux rechargements
   complets par jour — matin et après-midi).

## Tests

```bash
npm install           # jsdom, uniquement pour les tests de rendu
npm test              # noyau : parsing CELCAT, filtrage du TD, annulations
npm run test:sync     # synchro (faux CELCAT) : fusion, garde-fous, journal des changements
npm run test:changes  # changements : détection, silence quand rien ne bouge, bandeau + badges (jsdom)
npm run test:render   # rendu réel de la page sur les données de data/edt.json
npm run test:offline  # mode sans réseau (repli sur l'emploi du temps de secours)
npm run test:links    # liens eCampus, fin de la suppression des matières, boutons ‹ › (jsdom)
npm run test:all      # tout
```

## Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| Le planning ne change pas | Secrets `CELCAT_USERNAME` / `CELCAT_PASSWORD` manquants ou expirés, ou permissions de lecture seule | Vérifier **Settings → Secrets and variables → Actions** (`CELCAT_USERNAME` = n° étudiant sans `@etu.uvsq.fr`), puis lancer **Actions → Sync emploi du temps UVSQ → Run workflow** |
| Le planning de secours s'affiche | `data/edt.json` inaccessible et CELCAT indisponible | Vérifier que le fichier est bien publié sur `main` et consulter le dernier run Actions |
| Un cours manque / en trop | Mauvais TD sélectionné, ou groupe mal configuré | Choisir TD 1 ou TD 2 dans le sélecteur de la page (le choix est mémorisé). Le défaut se règle avec `tdGroup` dans `edt.config.json` |
| Le bandeau de changements n'apparaît pas | Aucun changement dans la fenêtre affichée (3 jours en arrière → 3 semaines en avant), changement déjà marqué « ✓ Vu », ou champ `changes` encore absent de `data/edt.json` | La cloche 🔔 indique toujours combien de changements sont connus. Le champ `changes` est écrit dès la première synchro qui détecte un changement (**Actions → « Sync emploi du temps UVSQ » → Run workflow**) |
| Un changement est signalé à tort | Créneau suspendu non repéré comme récurrent, ou groupe inattendu | Regarder l'entrée correspondante dans `changes` (`data/edt.json`) ; la comparaison se règle dans `diffWeeks` (`scripts/edt-changes.mjs`) |
| L'UVSQ change d'API | L'URL ou le format CELCAT a évolué | Adapter `scripts/sync-edt.mjs` (endpoints listés dans `edt.config.json`) |

Les tests `npm test`, `npm run test:changes`, `npm run test:render` et `npm run test:links` s'appuient
sur `data/edt.json` : si le format CELCAT évolue, ils échouent avant la mise en
production. `npm run test:changes` construit en plus un planning volontairement
modifié (annulation, nouveau cours, salle, horaire, cours retiré) et vérifie que
la page le signale — et qu'elle reste silencieuse quand rien ne bouge.

## Votre agenda personnel

En plus de l'emploi du temps officiel, vous pouvez importer vos propres événements
(rendez-vous, sport, démarches…) dans l'agenda :

1. Ouvrez le menu ⋮ → **Importer des événements**.
2. Collez votre agenda au format texte, une ligne par événement :
   ```
   Lundi 14/09 09:00-10:30 Réunion équipe #travail
   2026-09-15 14h00-15h30 Dentiste #santé
   Mercredi 16/09 08:00-09:00 Foot #sport
   Jeudi 17/09 11:00-12:00 Banque #perso
   ```
   Règle : **jour ou date (ISO ou JJ/MM), horaire, titre**, puis un **#tag** optionnel.
   Vous pouvez demander à votre IA d'écrire votre semaine dans ce format, puis copier-coller
   le résultat dans la boîte d'import.
3. Cliquez sur **Importer** : les événements s'ajoutent à votre agenda et s'affichent sur
   les bonnes journées. Ils sont enregistrés dans votre navigateur uniquement (localStorage),
   rien n'est envoyé sur un serveur.

Un événement personnel peut être supprimé avec la croix **×** de sa carte (ou en
le maintenant du doigt sur téléphone) → confirmer **Supprimer**. Les matières
officielles ne se suppriment plus : un clic ouvre leur page eCampus.

## Limites connues

- Le **nom du professeur** (« Prénom NOM ») s'affiche sur la carte (et à l'impression)
  quand CELCAT publie la ligne nominative en session authentifiée ; il est absent
  sinon — la page n'invente rien. Sur les petits créneaux (cartes compactes), seule
  la salle et l'intitulé restent, le nom réapparaît en infobulle au survol.
- Un changement détecté reste affiché jusqu'à ce qu'il soit marqué « ✓ Vu » : le
  bandeau n'est pas une notification poussée (pas de mail ni de push).
- La fraîcheur dépend de GitHub Actions (délai de quelques minutes) et du cache
  CDN de GitHub Pages.
- La **connexion à eCampus** est gérée par le SSO de l'université : la page ne
  peut pas la mémoriser (voir « Ce que le navigateur retient »).
