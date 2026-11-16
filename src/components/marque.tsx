/**
 * Glyphe de la marque : une maison tracée comme une parcelle, bornée à ses
 * sommets — le bien loué et la parcelle mesurée en un seul trait.
 *
 * Même dessin que scripts/icones.mjs, qui en tire les icônes de
 * l'application et le favicon : modifier les deux ensemble.
 *
 * Trait en currentColor, bornes creuses : le fond transparaît, le glyphe se
 * pose donc sur n'importe quelle surface. En pratique, toujours en
 * `text-sur-primaire` dans un carré `bg-primaire`.
 */
export function GlypheMarque({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" className={className} aria-hidden>
      <path
        strokeWidth={4}
        d="M18 28.35 L29 18.65 M35 18.65 L46 28.35 M49 35 V45 M45 49 H19 M15 45 V35"
      />
      <g strokeWidth={3}>
        <circle cx="32" cy="16" r="3.5" />
        <circle cx="15" cy="31" r="3.5" />
        <circle cx="49" cy="31" r="3.5" />
        <circle cx="15" cy="49" r="3.5" />
        <circle cx="49" cy="49" r="3.5" />
      </g>
    </svg>
  )
}
