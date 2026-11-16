/*
 * Génère toutes les icônes de l'application à partir d'un seul dessin.
 *
 *   node scripts/icones.mjs
 *
 * À relancer après toute modification du glyphe, puis commiter les fichiers
 * produits : ils sont servis tels quels, rien ne les régénère au build.
 * `sharp` est fourni par Next, inutile de l'ajouter aux dépendances.
 *
 * Le glyphe — une maison tracée comme une parcelle, bornée à ses sommets —
 * existe aussi en composant dans src/components/marque.tsx. Modifier les
 * deux ensemble.
 *
 * Produit :
 *   public/icons/casachams-{192,512}.png  manifeste, purpose "any" (coins arrondis)
 *   public/icons/casachams-maskable-512.png  manifeste, purpose "maskable" :
 *       plein cadre, glyphe dans la zone sûre (Android le recadre en cercle,
 *       goutte ou carré selon le fabricant)
 *   src/app/apple-icon.png  iPhone, 180 px, plein cadre (iOS arrondit lui-même
 *       et remplace la transparence par du noir)
 *   src/app/icon.svg        favicon net à toutes les tailles
 *   src/app/favicon.ico     favicon de repli, 16 / 32 / 48 px
 */
import sharp from 'sharp'
import { writeFile } from 'node:fs/promises'

const PRIMAIRE = '#0f766e'

// Grille de 64. Les côtés s'arrêtent dans l'épaisseur des anneaux : tracés
// jusqu'aux sommets, ils traverseraient les trous des bornes.
// `epaisseur` grossit le trait pour les favicons de 16 et 32 px, où le trait
// normal tombe sous le pixel et s'efface.
const glyphe = (epaisseur = 1) => `
<g fill="none" stroke="#fff">
  <path stroke-width="${4 * epaisseur}" d="M18 28.35 L29 18.65 M35 18.65 L46 28.35 M49 35 V45 M45 49 H19 M15 45 V35"/>
  <g stroke-width="${3 * epaisseur}">
    <circle cx="32" cy="16" r="3.5"/>
    <circle cx="15" cy="31" r="3.5"/>
    <circle cx="49" cy="31" r="3.5"/>
    <circle cx="15" cy="49" r="3.5"/>
    <circle cx="49" cy="49" r="3.5"/>
  </g>
</g>`

/** taille : côté en px · rayon : arrondi du fond · boite : côté de la grille du glyphe */
function dessin({ taille, rayon, boite, epaisseur }) {
  const marge = (taille - boite) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${taille}" height="${taille}" viewBox="0 0 ${taille} ${taille}">
<rect width="${taille}" height="${taille}" rx="${rayon}" fill="${PRIMAIRE}"/>
<svg x="${marge}" y="${marge}" width="${boite}" height="${boite}" viewBox="0 0 64 64">${glyphe(epaisseur)}</svg>
</svg>
`
}

// Proportions de l'icône : le glyphe occupe 64/72 du carré, l'arrondi 22 %.
const arrondie = (taille, epaisseur) =>
  dessin({ taille, rayon: taille * 0.22, boite: (taille * 64) / 72, epaisseur })
// Zone sûre « maskable » : un cercle de 40 % du côté. Le sommet le plus
// éloigné du glyphe est à 0,48 de la grille du centre ; à 64 % du côté, il
// tombe à 0,31 — à l'abri de tous les recadrages.
const pleinCadre = (taille, part) => dessin({ taille, rayon: 0, boite: taille * part })

// Rendu à 4× puis réduction : l'anticrénelage reste propre jusqu'à 16 px.
async function png(svg, taille) {
  return sharp(Buffer.from(svg), { density: 72 * 4 })
    .resize(taille, taille)
    .png({ compressionLevel: 9 })
    .toBuffer()
}

// Conteneur ICO qui embarque des PNG — accepté par tous les navigateurs.
function ico(images) {
  const entete = Buffer.alloc(6)
  entete.writeUInt16LE(0, 0)
  entete.writeUInt16LE(1, 2)
  entete.writeUInt16LE(images.length, 4)
  let position = 6 + 16 * images.length
  const repertoire = images.map(({ taille, donnees }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(taille, 0)
    e.writeUInt8(taille, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(donnees.length, 8)
    e.writeUInt32LE(position, 12)
    position += donnees.length
    return e
  })
  return Buffer.concat([entete, ...repertoire, ...images.map((i) => i.donnees)])
}

const sorties = [
  ['public/icons/casachams-192.png', await png(arrondie(192), 192)],
  ['public/icons/casachams-512.png', await png(arrondie(512), 512)],
  ['public/icons/casachams-maskable-512.png', await png(pleinCadre(512, 0.64), 512)],
  ['src/app/apple-icon.png', await png(pleinCadre(180, 64 / 72), 180)],
  ['src/app/icon.svg', arrondie(72)],
  [
    'src/app/favicon.ico',
    ico(
      await Promise.all(
        [16, 32, 48].map(async (taille) => ({
          taille,
          donnees: await png(arrondie(taille, taille <= 32 ? 1.4 : 1), taille),
        })),
      ),
    ),
  ],
]

for (const [chemin, contenu] of sorties) {
  await writeFile(chemin, contenu)
  console.log(chemin)
}
