/**
 * Parcours de cours pour grand debutant : chaque lecon = quelques cartes
 * d'explication illustrees (clavier ou portee) suivies d'un exercice a jouer
 * sur le piano. La validation se fait sur les notes reellement enfoncees.
 */

export type Tone = 'primary' | 'secondary'

export interface KeyboardArt {
  range: [number, number]
  highlight: { midi: number; label?: string; tone?: Tone }[]
}

export type NoteFigure = 'whole' | 'half' | 'quarter' | 'eighth'

export interface StaffArt {
  clef: 'treble' | 'bass'
  notes: { midi: number; label?: string; figure?: NoteFigure }[]
  caption?: string
}

export interface Card {
  text: string
  keyboard?: KeyboardArt
  staff?: StaffArt
}

export interface DrillStep {
  midis: number[]
  label: string
}

export interface Drill {
  instruction: string
  /** Ce qu'on montre pendant l'exercice : le clavier, la portee, ou les deux. */
  show: 'keyboard' | 'staff' | 'both'
  clef?: 'treble' | 'bass'
  /** Montrer les touches a jouer sur le clavier (faux = on lit la portee). */
  reveal: boolean
  steps: DrillStep[]
}

export interface Lesson {
  id: string
  title: string
  goal: string
  cards: Card[]
  drill: Drill
}

/** Etat d'un essai : toutes les notes attendues, une partie, ou une fausse. */
export type StepResult = 'ok' | 'partial' | 'wrong'

export function checkStep(step: DrillStep, pressed: Iterable<number>): StepResult {
  const held = new Set(pressed)
  for (const midi of held) if (!step.midis.includes(midi)) return 'wrong'
  return step.midis.every((m) => held.has(m)) ? 'ok' : 'partial'
}

const OCTAVE_C4: [number, number] = [60, 72]

export const LESSONS: Lesson[] = [
  {
    id: 'reperes',
    title: '1. Se reperer sur le clavier',
    goal: 'Trouver le Do central les yeux fermes.',
    cards: [
      {
        text:
          "Le clavier repete toujours le meme motif de 12 touches. Les touches noires y vont par groupes de 2 puis de 3 : c'est ton GPS, tout le reste se lit a partir de ces groupes.",
        keyboard: {
          range: [60, 72],
          highlight: [
            { midi: 61, tone: 'secondary' },
            { midi: 63, tone: 'secondary' },
            { midi: 66, tone: 'primary' },
            { midi: 68, tone: 'primary' },
            { midi: 70, tone: 'primary' },
          ],
        },
      },
      {
        text:
          "Le Do est la touche blanche situee juste a gauche d'un groupe de 2 touches noires. Il y en a un par octave, donc 7 ou 8 sur un piano complet.",
        keyboard: { range: OCTAVE_C4, highlight: [{ midi: 60, label: 'Do', tone: 'primary' }] },
      },
      {
        text:
          "Le Do central (note Do4 dans l'application) est celui qui tombe au milieu du clavier, en general face a la marque du piano. C'est le point de depart de presque tout.",
        keyboard: {
          range: [48, 84],
          highlight: [
            { midi: 48, label: 'Do3', tone: 'secondary' },
            { midi: 60, label: 'Do4', tone: 'primary' },
            { midi: 72, label: 'Do5', tone: 'secondary' },
            { midi: 84, label: 'Do6', tone: 'secondary' },
          ],
        },
      },
    ],
    drill: {
      instruction: 'Joue les Do demandes, en te reperant sur les groupes de 2 touches noires.',
      show: 'keyboard',
      reveal: true,
      steps: [
        { midis: [60], label: 'Do4, le Do central' },
        { midis: [72], label: "Do5, l'octave au-dessus" },
        { midis: [48], label: "Do3, l'octave en dessous" },
      ],
    },
  },
  {
    id: 'sept-notes',
    title: '2. Les sept notes',
    goal: 'Nommer et jouer Do Re Mi Fa Sol La Si.',
    cards: [
      {
        text:
          'La musique occidentale n’utilise que 7 noms de notes : Do, Re, Mi, Fa, Sol, La, Si. Apres le Si, on revient au Do : c’est la meme note, plus aigue. Cet intervalle s’appelle une octave.',
        keyboard: {
          range: OCTAVE_C4,
          highlight: [
            { midi: 60, label: 'Do', tone: 'primary' },
            { midi: 62, label: 'Re', tone: 'primary' },
            { midi: 64, label: 'Mi', tone: 'primary' },
            { midi: 65, label: 'Fa', tone: 'primary' },
            { midi: 67, label: 'Sol', tone: 'primary' },
            { midi: 69, label: 'La', tone: 'primary' },
            { midi: 71, label: 'Si', tone: 'primary' },
            { midi: 72, label: 'Do', tone: 'secondary' },
          ],
        },
      },
      {
        text:
          'Ces 7 notes blanches, jouees a la suite depuis le Do, forment la gamme de Do majeur. C’est la seule gamme sans aucune touche noire : d’ou son role de point de depart.',
      },
    ],
    drill: {
      instruction: 'Monte la gamme de Do, une note apres l’autre, avec la main droite.',
      show: 'keyboard',
      reveal: true,
      steps: [
        { midis: [60], label: 'Do4' },
        { midis: [62], label: 'Re4' },
        { midis: [64], label: 'Mi4' },
        { midis: [65], label: 'Fa4' },
        { midis: [67], label: 'Sol4' },
        { midis: [69], label: 'La4' },
        { midis: [71], label: 'Si4' },
        { midis: [72], label: 'Do5' },
      ],
    },
  },
  {
    id: 'cle-de-sol',
    title: '3. Lire la cle de sol',
    goal: 'Reconnaitre les notes de la main droite sur la portee.',
    cards: [
      {
        text:
          'La portee est faite de 5 lignes et 4 interlignes. Une note peut se poser sur une ligne ou dans un interligne. Plus elle est haute sur la portee, plus le son est aigu.',
        staff: { clef: 'treble', notes: [{ midi: 64, label: 'Mi4' }, { midi: 67, label: 'Sol4' }, { midi: 71, label: 'Si4' }, { midi: 74, label: 'Re5' }, { midi: 77, label: 'Fa5' }], caption: 'Les notes posees SUR les lignes : Mi, Sol, Si, Re, Fa (de bas en haut).' },
      },
      {
        text:
          'Dans les interlignes, de bas en haut : Fa, La, Do, Mi. Beaucoup de debutants retiennent le mot FA-LA-DO-MI.',
        staff: { clef: 'treble', notes: [{ midi: 65, label: 'Fa4' }, { midi: 69, label: 'La4' }, { midi: 72, label: 'Do5' }, { midi: 76, label: 'Mi5' }] },
      },
      {
        text:
          'Le Do central n’a pas de place sur la portee : on lui ajoute une petite ligne supplementaire juste en dessous. C’est le repere le plus utile de la cle de sol.',
        staff: { clef: 'treble', notes: [{ midi: 60, label: 'Do4' }, { midi: 62, label: 'Re4' }, { midi: 64, label: 'Mi4' }], caption: 'Do central, puis Re et Mi juste au-dessus.' },
      },
    ],
    drill: {
      instruction: 'Lis la note affichee sur la portee et joue-la. Le clavier ne t’indique pas la reponse.',
      show: 'staff',
      clef: 'treble',
      reveal: false,
      steps: [
        { midis: [60], label: 'Do4' },
        { midis: [64], label: 'Mi4' },
        { midis: [67], label: 'Sol4' },
        { midis: [62], label: 'Re4' },
        { midis: [65], label: 'Fa4' },
        { midis: [71], label: 'Si4' },
        { midis: [72], label: 'Do5' },
      ],
    },
  },
  {
    id: 'cle-de-fa',
    title: '4. Lire la cle de fa',
    goal: 'Reconnaitre les notes de la main gauche.',
    cards: [
      {
        text:
          'La portee du bas, en cle de fa, est celle de la main gauche : elle couvre les sons graves. Les memes lignes ne portent donc pas les memes notes qu’en cle de sol.',
        staff: { clef: 'bass', notes: [{ midi: 43, label: 'Sol2' }, { midi: 47, label: 'Si2' }, { midi: 50, label: 'Re3' }, { midi: 53, label: 'Fa3' }, { midi: 57, label: 'La3' }], caption: 'Sur les lignes : Sol, Si, Re, Fa, La.' },
      },
      {
        text:
          'Dans les interlignes : La, Do, Mi, Sol. Et le Do central se retrouve sur une ligne supplementaire, cette fois AU-DESSUS de la portee.',
        staff: { clef: 'bass', notes: [{ midi: 45, label: 'La2' }, { midi: 48, label: 'Do3' }, { midi: 52, label: 'Mi3' }, { midi: 55, label: 'Sol3' }, { midi: 60, label: 'Do4' }] },
      },
    ],
    drill: {
      instruction: 'Joue avec la main gauche la note affichee en cle de fa.',
      show: 'staff',
      clef: 'bass',
      reveal: false,
      steps: [
        { midis: [48], label: 'Do3' },
        { midis: [43], label: 'Sol2' },
        { midis: [53], label: 'Fa3' },
        { midis: [45], label: 'La2' },
        { midis: [52], label: 'Mi3' },
        { midis: [60], label: 'Do4 (le Do central)' },
      ],
    },
  },
  {
    id: 'rythme',
    title: '5. Le rythme',
    goal: 'Comprendre la duree des notes et la mesure.',
    cards: [
      {
        text:
          'La forme de la note indique sa duree, comptee en temps (la pulsation reguliere que tu tapes du pied). Ronde = 4 temps, blanche = 2 temps, noire = 1 temps, croche = un demi-temps.',
        staff: {
          clef: 'treble',
          notes: [
            { midi: 67, label: 'ronde (4)', figure: 'whole' },
            { midi: 67, label: 'blanche (2)', figure: 'half' },
            { midi: 67, label: 'noire (1)', figure: 'quarter' },
            { midi: 67, label: 'croche (1/2)', figure: 'eighth' },
          ],
        },
      },
      {
        text:
          'Les barres verticales decoupent la portee en mesures. En 4/4, la mesure la plus courante, chaque mesure contient l’equivalent de 4 noires. Tu comptes 1, 2, 3, 4 puis tu recommences.',
      },
      {
        text:
          'Dans le mode Jouer, le mode Attente ignore le rythme (il attend la bonne note aussi longtemps qu’il faut) : c’est fait pour apprendre les notes. Une fois qu’elles sont en place, passe en Tempo reel et ralentis la vitesse pour travailler le rythme.',
      },
    ],
    drill: {
      instruction: 'Compte 1-2-3-4 a voix haute et joue un Do4 sur chaque temps, bien regulier.',
      show: 'keyboard',
      reveal: true,
      steps: [
        { midis: [60], label: 'temps 1' },
        { midis: [60], label: 'temps 2' },
        { midis: [60], label: 'temps 3' },
        { midis: [60], label: 'temps 4' },
      ],
    },
  },
  {
    id: 'alterations',
    title: '6. Dieses et bemols',
    goal: 'Utiliser les touches noires.',
    cards: [
      {
        text:
          'Un diese (♯) monte la note d’un demi-ton : la touche immediatement a droite, noire le plus souvent. Un bemol (♭) la descend d’un demi-ton, vers la gauche.',
        keyboard: {
          range: OCTAVE_C4,
          highlight: [
            { midi: 61, label: 'Do♯', tone: 'primary' },
            { midi: 63, label: 'Re♯', tone: 'primary' },
            { midi: 66, label: 'Fa♯', tone: 'primary' },
            { midi: 68, label: 'Sol♯', tone: 'primary' },
            { midi: 70, label: 'La♯', tone: 'primary' },
          ],
        },
      },
      {
        text:
          'Une meme touche noire a donc deux noms : celle entre Do et Re s’appelle Do♯ ou Re♭ selon le contexte. Et attention : entre Mi et Fa, comme entre Si et Do, il n’y a pas de touche noire — ces notes sont deja voisines d’un demi-ton.',
      },
    ],
    drill: {
      instruction: 'Joue les touches noires demandees.',
      show: 'keyboard',
      reveal: true,
      steps: [
        { midis: [61], label: 'Do♯4 (= Re♭4)' },
        { midis: [66], label: 'Fa♯4 (= Sol♭4)' },
        { midis: [58], label: 'La♯3 (= Si♭3)' },
      ],
    },
  },
  {
    id: 'intervalles',
    title: '7. Les intervalles',
    goal: 'Mesurer la distance entre deux notes.',
    cards: [
      {
        text:
          'Un intervalle se compte en incluant les deux notes : de Do a Re il y a une seconde, de Do a Mi une tierce, de Do a Sol une quinte, de Do au Do suivant une octave.',
        keyboard: {
          range: OCTAVE_C4,
          highlight: [
            { midi: 60, label: 'Do', tone: 'primary' },
            { midi: 64, label: 'tierce', tone: 'secondary' },
            { midi: 67, label: 'quinte', tone: 'secondary' },
            { midi: 72, label: 'octave', tone: 'secondary' },
          ],
        },
      },
      {
        text:
          'Pour etre precis on compte en demi-tons, touches noires comprises : la tierce majeure fait 4 demi-tons, la tierce mineure 3, la quinte juste 7. Ces trois nombres suffisent a construire tous les accords de base.',
      },
    ],
    drill: {
      instruction: 'Joue les deux notes ensemble, avec le pouce et un autre doigt.',
      show: 'keyboard',
      reveal: true,
      steps: [
        { midis: [60, 64], label: 'Do + Mi : une tierce majeure (4 demi-tons)' },
        { midis: [60, 67], label: 'Do + Sol : une quinte juste (7 demi-tons)' },
        { midis: [60, 72], label: 'Do + Do : une octave (12 demi-tons)' },
      ],
    },
  },
  {
    id: 'accords-majeurs',
    title: '8. Les accords majeurs',
    goal: 'Construire et jouer un accord majeur.',
    cards: [
      {
        text:
          'Un accord de base (une triade) empile 3 notes. Pour un accord majeur, la recette est toujours la meme : la note de depart, puis +4 demi-tons, puis +3 demi-tons.',
        keyboard: {
          range: OCTAVE_C4,
          highlight: [
            { midi: 60, label: 'Do', tone: 'primary' },
            { midi: 64, label: 'Mi', tone: 'primary' },
            { midi: 67, label: 'Sol', tone: 'primary' },
          ],
        },
      },
      {
        text:
          'Do majeur = Do, Mi, Sol. Applique la meme recette ailleurs : Fa majeur = Fa, La, Do. Sol majeur = Sol, Si, Re. Le son est franc, lumineux.',
        staff: { clef: 'treble', notes: [{ midi: 60 }, { midi: 64 }, { midi: 67 }], caption: 'Do majeur : les 3 notes sont ecrites l’une au-dessus de l’autre.' },
      },
    ],
    drill: {
      instruction: 'Joue les 3 notes en meme temps (pouce, majeur, auriculaire).',
      show: 'both',
      clef: 'treble',
      reveal: true,
      steps: [
        { midis: [60, 64, 67], label: 'Do majeur' },
        { midis: [65, 69, 72], label: 'Fa majeur' },
        { midis: [67, 71, 74], label: 'Sol majeur' },
      ],
    },
  },
  {
    id: 'accords-mineurs',
    title: '9. Les accords mineurs',
    goal: 'Entendre et jouer la couleur mineure.',
    cards: [
      {
        text:
          'L’accord mineur inverse la recette : +3 demi-tons puis +4. Une seule note change par rapport au majeur — celle du milieu, abaissee d’un demi-ton — et toute la couleur bascule vers quelque chose de plus sombre.',
        keyboard: {
          range: [57, 72],
          highlight: [
            { midi: 57, label: 'La', tone: 'primary' },
            { midi: 60, label: 'Do', tone: 'primary' },
            { midi: 64, label: 'Mi', tone: 'primary' },
          ],
        },
      },
      {
        text:
          'La mineur = La, Do, Mi. Re mineur = Re, Fa, La. Mi mineur = Mi, Sol, Si. Compare a l’oreille avec les accords majeurs de la lecon precedente.',
      },
    ],
    drill: {
      instruction: 'Joue les 3 notes ensemble et ecoute la difference avec le majeur.',
      show: 'both',
      clef: 'treble',
      reveal: true,
      steps: [
        { midis: [57, 60, 64], label: 'La mineur' },
        { midis: [62, 65, 69], label: 'Re mineur' },
        { midis: [64, 67, 71], label: 'Mi mineur' },
      ],
    },
  },
  {
    id: 'grille',
    title: '10. Ta premiere grille d’accords',
    goal: 'Enchainer 4 accords et accompagner une chanson.',
    cards: [
      {
        text:
          'L’enchainement Do — Sol — La mineur — Fa (les degres I, V, vi, IV) est la grille de centaines de chansons pop. Une fois ces 4 accords sous les doigts, tu peux accompagner enormement de morceaux.',
      },
      {
        text:
          'Astuce : plutot que de sauter partout, garde les mains proches. Ici les accords sont choisis pour rester dans la meme zone du clavier. Joue chaque accord sur 4 temps, puis passe au suivant.',
        keyboard: {
          range: [53, 72],
          highlight: [
            { midi: 60, label: 'Do', tone: 'primary' },
            { midi: 55, label: 'Sol', tone: 'secondary' },
            { midi: 57, label: 'Lam', tone: 'primary' },
            { midi: 53, label: 'Fa', tone: 'secondary' },
          ],
        },
      },
    ],
    drill: {
      instruction: 'Enchaine la grille. Prends ton temps entre chaque accord.',
      show: 'both',
      clef: 'treble',
      reveal: true,
      steps: [
        { midis: [60, 64, 67], label: 'Do majeur (I)' },
        { midis: [55, 59, 62], label: 'Sol majeur (V)' },
        { midis: [57, 60, 64], label: 'La mineur (vi)' },
        { midis: [53, 57, 60], label: 'Fa majeur (IV)' },
      ],
    },
  },
]
