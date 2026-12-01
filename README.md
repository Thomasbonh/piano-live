# Piano Live

> **Projet personnel.** L'application fonctionne entièrement dans le navigateur : pas de serveur, pas de compte, la progression reste en local (localStorage).

![Piano Live : les notes descendent vers le clavier, le morceau attend la bonne touche](docs/screenshot.png)

**Stack** : React 19 · TypeScript · Vite · Web MIDI API · Web Audio API — 100 % navigateur, sans serveur.

- **Mode Attente** : le morceau se fige jusqu'à ce que la bonne touche soit jouée ; puis **Tempo réel** et **Écoute**.
- Main gauche / main droite / deux mains, vitesse réglable, **boucle A-B** sur un passage difficile.
- Partition, doigtés, onglet **Cours** pour partir de zéro, statistiques de précision par séance.
- Fonctionne avec un vrai piano en USB, le clavier de l'ordinateur ou la souris.

Apprendre le piano au clavier MIDI, sur le principe de Flowkey : les notes
descendent vers le clavier a l'ecran, le morceau **attend que tu joues la bonne
touche** avant de continuer.

## Demarrer

```bash
npm install
npm run piano
npm run dev
```

`npm run piano` telecharge une fois pour toutes les echantillons de piano
(~2 Mo) dans `public/piano/`. Sans eux l'application fonctionne quand meme,
avec un son de synthetiseur de secours et un indicateur « son de secours ».

Puis ouvrir http://localhost:5180 dans **Chrome, Edge ou Opera** (la Web MIDI API
n'existe pas dans Firefox ni Safari).

## Brancher le piano

1. Relier le piano a l'ordinateur en **USB** (port "USB to Host" du piano), ou via
   une interface MIDI-USB si le piano n'a qu'une prise DIN 5 broches.
2. Cliquer sur **Connecter mon piano** et accepter la demande d'acces MIDI.
3. Choisir l'entree dans la liste si plusieurs peripheriques apparaissent.

Une fois l'acces accorde, l'app se reconnecte seule aux visites suivantes (plus
besoin de recliquer). Debrancher le piano touche ou pedale enfoncee les relache.

Aucun pilote n'est necessaire : les pianos numeriques sont "class compliant".
Le navigateur ne voit le peripherique que s'il n'est pas deja monopolise par un
autre logiciel (ferme Ableton / GarageBand / MIDI-OX avant).

Sans piano sous la main : cocher **Clavier PC** (rangees Q/S/D/F... = touches
blanches, Z/E/T/Y/U = touches noires) ou cliquer directement les touches a l'ecran.

## Modes

| Mode | Comportement |
| --- | --- |
| **Attente** | Le defilement se fige sur chaque note/accord jusqu'a ce que tu joues juste. Une note juste jouee jusqu'a 0,3 s avant l'arrivee de son bloc est acceptee (le morceau ne s'arrete alors pas). A l'arret, jouer la premiere note attendue lance le morceau. C'est le mode d'apprentissage. |
| **Tempo reel** | Le morceau defile au tempo, fenetre de tolerance de 280 ms, les notes ratees sont comptees. Une note sautee dans un trait rapide ne compte qu'une erreur (les suivantes, jouees juste, restent justes). |
| **Ecoute** | Lecture seule, pour entendre le morceau avant de le travailler. |

Reglages : main droite / gauche / deux mains (la main non travaillee est jouee
automatiquement en accompagnement, et affichee en retrait, sans doigtes), vitesse 25-150 %, anticipation (hauteur de
chute), noms des notes, volume.

## Cours

L'onglet **Cours** contient un parcours de 10 lecons pour grand debutant : se
reperer sur le clavier, les 7 notes, lire la cle de sol puis la cle de fa, le
rythme, les alterations, les intervalles, les accords majeurs et mineurs, et une
premiere grille d'accords.

Chaque lecon expose quelques cartes illustrees (clavier annote ou portee) puis un
**exercice valide au piano** : la note ou l'accord demande doit etre joue pour
passer a la suite. Les exercices de lecture n'affichent pas la reponse sur le
clavier. Les erreurs sont comptees, la progression est gardee dans le navigateur.

Sans piano branche, les touches a l'ecran suffisent : pour les accords, un clic
verrouille la touche (impossible d'en cliquer trois a la fois a la souris) et un
deuxieme clic la relache.

## Suivi du travail

Le bouton **Progression** ouvre le bilan : temps de piano total, temps par
morceau, nombre de passages joues, meilleure justesse et surtout **les notes que
tu rates le plus** — l'erreur est imputee a la note *attendue*, pas a la fausse
note jouee, ce qui designe le passage a retravailler.

Un morceau mene a son terme n'est compte comme « passage joue » que si des notes
ont ete jouees et qu'on n'est pas en mode Ecoute : ecouter un morceau
n'inscrirait sinon un faux record de 100 %.

A la fin d'un morceau, un bilan propose de rejouer, ou de rejouer **10 % plus
vite** si la justesse depasse 90 %.

Les reglages (mode, main, vitesse, affichage, metronome...) sont conserves d'une
session a l'autre. L'onglet passe en arriere-plan met la lecture en pause : le
navigateur y etrangle la boucle d'animation, le morceau se trainerait.

## Raccourcis clavier

`Espace` lecture/pause · `←` `→` reculer/avancer de 5 s · `↑` `↓` vitesse ± 5 %
· `1` `2` `3` Attente / Tempo reel / Ecoute · `A` `B` bornes de boucle · `L`
activer la boucle · `C` l'effacer · `M` metronome · `?` la liste complete.
Les raccourcis a lettres sont desactives quand « Clavier PC » est coche.

## Niveau de difficulte

Chaque morceau recoit une note de 1 a 5 etoiles (Debutant, Facile,
Intermediaire, Avance, Expert), calculee automatiquement a partir des notes du
fichier : densite de notes, passages les plus charges, taille des accords, part
de touches noires, deplacements de main (plus d'une octave couverte en une
seconde) et independance des mains (densite de la main la moins active). Le
niveau apparait dans la liste des morceaux et dans un badge ; l'infobulle donne
le detail, dont le niveau de chaque main prise separement.

Calibrage verifie sur de vrais fichiers MIDI : gamme de Do et Twinkle en 1,
Prelude BWV 846 et Ode a la joie en 2, Gymnopedie en 3, Lettre a Elise complete
en 4, Fantaisie-Impromptu, Vol du bourdon et 3e mouvement du Clair de lune en 5.
C'est une estimation mecanique : elle ignore la nuance, la pedale et la
lisibilite du rythme.

## Boucle A -> B

Le plus simple : **glisser directement sur la partition** pour surligner le
passage a travailler. Les bornes sont calees sur la pulsation la plus proche, la
lecture saute au debut de la selection et la boucle demarre. Sur la partition :
clic simple pour se deplacer, double-clic pour effacer la selection.

Sans la partition, les boutons **A** et **B** posent les bornes a la position
courante, **⟳** active la boucle et **✕** l'efface (le bouton ↺ ramene alors au
point A). En mode Attente, la derniere note avant B doit etre jouee avant que la
boucle ne reparte. Changer de morceau efface la boucle.

## Partition

La case **Partition** affiche au-dessus du clavier une portee (cle de sol + cle de
fa) qui defile avec une tete de lecture. C'est une **portee simplifiee** : tetes
de notes au bon degre, alterations, lignes supplementaires, hampes et barres de
mesure — mais pas de silences, pas de ligatures, pas d'armure, et la mesure est
supposee en 4/4.

## Morceaux

Quatre morceaux du domaine public sont inclus (gamme de Do, Ode a la joie,
Prelude en Do BWV 846 de Bach, Lettre a Elise). Le bouton **+ Importer un MIDI**
charge n'importe quel fichier `.mid` : la piste la plus aigue devient la main
droite, l'autre la main gauche (si le fichier n'a qu'une piste, la coupe se fait
au Do central).

Les morceaux importes sont gardes dans la **bibliotheque** (localStorage du
navigateur) : ils reapparaissent au prochain lancement, et l'app rouvre le
dernier morceau travaille. Le bouton ✕ a cote de la liste en retire un.
Attention : vider les donnees de navigation efface la bibliotheque.

## Verifications

```bash
npm run check
```

Teste hors navigateur la logique du moteur (attente, accords, erreurs, vitesse,
boucle A/B), la bibliotheque, l'import MIDI et les cours (coherence des lecons,
recettes d'accords, validation des exercices). `npm run build` lance en plus le
typage complet.

## Architecture

| Fichier | Role |
| --- | --- |
| `src/lib/engine.ts` | Moteur de jeu : horloge, gel en mode attente, boucle A/B, validation des accords, score. |
| `src/lib/song.ts` | Types, regroupement des notes en accords, parsing des fichiers MIDI. |
| `src/lib/library.ts` | Bibliotheque persistante et progression des cours (localStorage). |
| `src/lib/prefs.ts` | Reglages de travail conserves d'une session a l'autre. |
| `src/lib/stats.ts` | Suivi : temps, passages, justesse, notes les plus ratees. |
| `src/lib/difficulty.ts` | Estimation automatique du niveau d'un morceau. |
| `src/lib/notation.ts` | Primitives de dessin de la notation, partagees partition / cours. |
| `src/lib/lessons.ts` | Contenu des 10 lecons et validation des exercices. |
| `src/components/SheetMusic.tsx` | Portee qui defile + selection du passage a boucler. |
| `src/components/Lessons.tsx` | Ecran Cours : lecons, exercices, progression. |
| `src/components/Staff.tsx`, `MiniKeyboard.tsx` | Illustrations et surface de saisie des cours. |
| `src/lib/synth.ts` | Synthetiseur Web Audio (accompagnement + retour sonore). |
| `src/lib/layout.ts` | Geometrie du clavier (position des touches blanches/noires). |
| `src/components/Stage.tsx` | Canvas unique : notes qui tombent + clavier, boucle requestAnimationFrame. |
| `src/hooks/useMidiInput.ts` | Web MIDI (peripheriques, note on/off) + repli clavier d'ordinateur. |

## Son

Les notes sont jouees par un piano echantillonne : **Salamander Grand Piano**,
d'Alexander Holm, sous licence **CC-BY 3.0** (un echantillon tous les 3
demi-tons, les hauteurs intermediaires sont transposees a la lecture). Les
fichiers sont recuperes depuis les ressources publiques de Tone.js par
`npm run piano`. Le metronome et le son de secours restent synthetises.

La pedale forte du piano (controleur MIDI 64) est prise en compte : les notes
relachees continuent de sonner tant que la pedale est enfoncee.

**Pedale a la lecture** (Affichage > Pedale a la lecture, active par defaut) :
les notes jouees par l'application sonnent jusqu'a la barre de mesure au lieu de
leur duree ecrite. Sans elle, une piece arpegee comme le Prelude en Do sonne
detachee et faux a l'oreille : ses doubles croches ne durent que 0,23 s sur une
mesure de 3,6 s, donc l'harmonie ne s'accumule jamais, alors qu'un pianiste la
laisse sonner a la pedale. Ne concerne que le son de l'application, pas les
notes que tu joues.

## Limites connues

- Web MIDI : Chrome / Edge / Opera uniquement, et en HTTPS ou sur localhost.
- La portee est simplifiee (voir plus haut), ce n'est pas une gravure d'edition.
- Les doigtes sont une **suggestion automatique** : la logique de base (un doigt
  par degre, passage du pouce dans les traits conjoints, repartition des accords)
  est respectee, mais un doigte d'edition tient compte du contexte musical.
- Le suivi de progression est conserve dans ce navigateur et visible via
  **Progression**. Il n'est pas synchronise entre appareils. Le mode Ecoute
  n'ajoute pas de temps de travail.
- Les morceaux inclus sont tous du domaine public. Une oeuvre encore protegee
  (Einaudi, Yiruma, musiques de films...) ne peut pas etre livree dans l'app :
  il faut passer par l'import d'un fichier MIDI que tu possedes.
