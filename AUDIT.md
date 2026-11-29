# Audit Piano Live — 21/10/2026

## État trouvé

- Dossier `Desktop\piano-live`, Vite 6 + React 19 + TypeScript strict, Web MIDI, port 5180. **Pas de dépôt git** (aucun historique, aucun retour arrière possible).
- ~7 300 lignes : `App.tsx` (1 000 lignes), moteur `lib/engine.ts`, 13 composants, 20 modules `lib/`, une suite de tests headless `scripts/check-engine.ts` (849 lignes).
- `tsc --noEmit`, `npm run build` et `npm run check` passaient déjà. L'app démarre sans erreur console.
- Ce n'est plus « une app ChatGPT » : d'après les notes des sessions précédentes, l'essentiel (cours, guide pas à pas, difficulté, partition, statistiques…) a été construit avec Claude depuis le 29/07/2026.

## Bugs trouvés et corrigés (chacun reproduit avant correction)

| # | Bug | Preuve | Correction |
|---|-----|--------|------------|
| 1 | **Mode Attente : une note juste jouée un peu avant l'arrivée de son bloc était refusée** (touche rouge, à rejouer). Jouer un trait rapide à peu près en mesure faisait rougir une note sur deux. | Script headless : Ré joué 150 ms en avance → refusé, le morceau s'arrête quand même dessus. | Marge de 0,3 s (temps réel, donc ajustée à la vitesse) ; un accord déjà joué est franchi sans arrêt. |
| 2 | **Tempo réel : une note sautée dans un passage rapide faisait compter les notes justes suivantes comme fausses.** | Prélude, 12 doubles croches, une seule note sautée → 9 justes / 5 erreurs au lieu de 11 / 1 (64 % affichés au lieu de 92 %). | Une note est rapprochée du premier accord de la fenêtre qui l'attend, plus seulement de l'accord courant. |
| 3 | **Lettre à Élise (morceau inclus) : rythme faux et mains décalées.** Les La / Si / Do longs duraient une double croche de trop, la main droite glissait d'une double croche par mesure par rapport à la gauche, et la gauche jouait deux mesures après la fin de la mélodie. | Dump des temps d'attaque : accord Mi–Sol# à 7 temps, Si de la mélodie à 7,5. | Durées corrigées (croches), fin de phrase réelle (mes. 6-8) rétablie. |
| 4 | **MIDI : débrancher (ou changer de) clavier avec une touche ou la pédale enfoncée laissait la note « coincée »** : la touche ne répondait plus ensuite, la pédale restait enfoncée côté son. | Faux clavier MIDI injecté dans le navigateur, code d'origine : après rebranchement, le 2e appui sur Mi4 n'arrive jamais au moteur. | Notes et pédale tenues sur l'appareil relâchées à sa déconnexion. |
| 5 | **Toute l'app se re-rendait ~16 fois par seconde en permanence, même à l'arrêt.** | Compteur temporaire : 1 rendu par image publiée à l'arrêt ; 0 après correction (les rendus continuent pendant la lecture). | Instantané du moteur publié seulement s'il a changé. |

## Améliorations ajoutées

- **Lancer le morceau en jouant la première note** (mode Attente, hors guide et hors fenêtre ouverte) : plus besoin de lâcher le clavier pour la barre d'espace.
- **Main jouée par l'application affichée en retrait** (sans doigtés ni noms) : avant, un débutant en « Main droite » voyait les accords de main gauche exactement comme ses propres notes, doigtés compris.
- **Reconnexion MIDI automatique** quand l'accès a déjà été accordé dans ce navigateur.
- Notes validées en avance affichées en vert dans le bloc qui tombe.
- 16 tests ajoutés à `npm run check` (note anticipée, cascade d'erreurs, démarrage au clavier, alignement des mains de la Lettre à Élise — ce dernier échoue bien sur l'ancien fichier).

## Ce qui a été vérifié, et comment

- **Testé** : `tsc`, `npm run build`, `npm run check` (tout vert) ; dans le navigateur : rendu, main en retrait, démarrage au clavier (fausse note → rien, bonne note → lecture + 1 juste), guide pas à pas, absence d'erreur console après rechargement complet ; MIDI avec un **faux clavier simulé** (branchement, note, débranchement touche/pédale enfoncée, rebranchement).
- **Pas testé avec du vrai matériel** : je n'ai pas accès à ton clavier. Le navigateur intégré refuse l'accès MIDI : la **reconnexion automatique** n'a donc pas pu être essayée.

### À vérifier toi-même avec ton piano (5 minutes, dans Chrome)

1. `npm run dev`, ouvrir http://localhost:5180, « Connecter mon piano », accepter.
2. Recharger la page : le piano doit apparaître **sans recliquer**.
3. Gamme de Do, mode Attente, à l'arrêt : jouer Do4 → le morceau démarre. Jouer la gamme un peu en avance sur les blocs : aucune touche ne doit rougir.
4. Tempo réel, Prélude, sauter volontairement une note : une seule erreur doit s'ajouter.
5. Tenir une touche et débrancher le câble USB, rebrancher : la touche doit répondre normalement.
6. Si tu entends un écho (le son du piano + celui de l'app) : décocher Réglages › « Son de mes notes ».

## Ce qui reste (non corrigé)

- **Métronome et accompagnement calés sur les images d'animation** et pas sur l'horloge audio : léger flottement (±1 image), plus sensible si l'ordinateur rame. C'est la vraie faiblesse restante pour travailler le rythme.
- **Mesure à 4/4 supposée partout** (accent du métronome, « pédale à la lecture », partition) : faux pour la Lettre à Élise (3/8) et tout morceau à 3 temps.
- **Accords** : en Attente, on peut valider un accord en arpégeant les notes une à une ; la durée tenue des notes n'est jamais évaluée.
- Temps de jeu mesuré à l'image et pas à l'horodatage MIDI (imprécision de 6 à 16 ms, négligeable devant la tolérance de 90 ms).
- Code : `App.tsx` fait 1 000 lignes avec ~30 `useState` ; JSX sur une ligne dans plusieurs composants ; textes de l'interface mélangés avec et sans accents (« Morceau termine » / « Session terminée ») ; `Discover` affiche un texte figé (« Tu travailles les 8 premières mesures du Prélude ») ; `AttemptComparison` recrée un contexte audio et redécode tous les échantillons à chaque essai.
- Pas de git.
