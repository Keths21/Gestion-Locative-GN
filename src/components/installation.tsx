'use client'

/**
 * Invitation à installer l'application (PWA).
 *
 * Le manifeste et le service worker suffisent à rendre l'application
 * installable, mais rien ne le faisait savoir : Chrome n'affiche son bandeau
 * qu'une fois, discrètement, et Safari jamais. Sur le terrain, l'application
 * restait donc ouverte dans un onglet, barre d'adresse comprise.
 *
 * Trois cas :
 *  - Android (Chrome, Samsung Internet, Edge) : le navigateur émet
 *    `beforeinstallprompt`. On garde l'événement et on le rejoue au clic.
 *  - iPhone / iPad : aucune API. On explique le geste « Partager → Sur
 *    l'écran d'accueil » dans une feuille.
 *  - Déjà installée, ou navigateur incapable : on n'affiche rien.
 *
 * L'état vit au niveau du module, pas dans un composant : l'événement n'est
 * émis qu'une fois par chargement, souvent avant que React ait fini
 * d'hydrater, et il est partagé par le bandeau et l'entrée du menu.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Download, Share, SquarePlus, Smartphone, X } from 'lucide-react'
import { Bouton } from '@/components/ui'
import { cn } from '@/lib/utils'

type InviteInstallation = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Mode = 'installee' | 'invite' | 'ios' | 'aucun'

const CLE_ECARTEE = 'casachams:installation-ecartee'

let invite: InviteInstallation | null = null
let installee = false
let feuilleOuverte = false
let ecarteeEnMemoire = false
const abonnes = new Set<() => void>()
const prevenir = () => abonnes.forEach((f) => f())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Retient le mini-bandeau de Chrome : l'invitation passe par notre bouton,
    // qui reste disponible au lieu d'apparaître une fois puis de disparaître.
    e.preventDefault()
    invite = e as InviteInstallation
    prevenir()
  })
  window.addEventListener('appinstalled', () => {
    invite = null
    installee = true
    prevenir()
  })
}

function abonner(f: () => void) {
  abonnes.add(f)
  return () => {
    abonnes.delete(f)
  }
}

function estIOS() {
  const ua = navigator.userAgent
  // L'iPad se présente comme un Mac depuis iPadOS 13 : seul l'écran tactile
  // le trahit.
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

function lireMode(): Mode {
  if (installee) return 'installee'
  const autonome =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (autonome) return 'installee'
  if (invite) return 'invite'
  if (estIOS()) return 'ios'
  return 'aucun'
}

function lireEcartee() {
  if (ecarteeEnMemoire) return true
  // Navigation privée ou stockage bloqué : on retombe sur la mémoire du module,
  // le bandeau reviendra au prochain chargement, sans plus.
  try {
    return localStorage.getItem(CLE_ECARTEE) === '1'
  } catch {
    return false
  }
}

function ecarterBandeau() {
  ecarteeEnMemoire = true
  try {
    localStorage.setItem(CLE_ECARTEE, '1')
  } catch {}
  prevenir()
}

function demanderInstallation() {
  if (invite) {
    // Un événement ne se rejoue qu'une fois. Si l'utilisateur refuse, le
    // navigateur en émettra un nouveau plus tard, et le bouton reviendra.
    const evt = invite
    invite = null
    prevenir()
    evt.prompt().catch(() => {})
    return
  }
  if (estIOS()) {
    feuilleOuverte = true
    prevenir()
  }
}

function fermerFeuille() {
  feuilleOuverte = false
  prevenir()
}

// Côté serveur, on ne sait rien : rien ne s'affiche avant l'hydratation.
const useMode = () => useSyncExternalStore(abonner, lireMode, () => 'aucun' as Mode)
const useEcartee = () => useSyncExternalStore(abonner, lireEcartee, () => true)
const useFeuilleOuverte = () => useSyncExternalStore(abonner, () => feuilleOuverte, () => false)

const installable = (mode: Mode) => mode === 'invite' || mode === 'ios'

/**
 * Bandeau sous l'en-tête mobile. Écarté une fois, il ne revient pas :
 * l'entrée du menu reste là pour qui change d'avis.
 */
export function BandeauInstallation() {
  const mode = useMode()
  const ecartee = useEcartee()
  if (!installable(mode) || ecartee) return null

  return (
    <div className="relative z-[1100] flex shrink-0 items-center gap-3 border-b border-primaire/20 bg-primaire-tenue py-1.5 pl-4 pr-1.5 lg:hidden">
      <Smartphone className="h-4 w-4 shrink-0 text-primaire" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-primaire">
        Installez CASA CHAMS sur ce téléphone
      </p>
      <Bouton onClick={demanderInstallation} className="shrink-0">
        Installer
      </Bouton>
      <button
        onClick={ecarterBandeau}
        aria-label="Masquer l'invitation à installer"
        className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--rayon)] text-primaire transition-colors duration-150 hover:bg-primaire/10"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

/** Entrée du menu latéral, présente tant que l'application est installable. */
export function EntreeInstallation({ className, onClick }: { className: string; onClick?: () => void }) {
  const mode = useMode()
  if (!installable(mode)) return null

  return (
    <button
      onClick={() => {
        onClick?.()
        demanderInstallation()
      }}
      className={cn('w-full cursor-pointer', className)}
    >
      <Download className="h-[18px] w-[18px] shrink-0" aria-hidden />
      Installer l&apos;application
    </button>
  )
}

/**
 * Marche à suivre sur iPhone. Rendue dans <body> par un portail : le menu
 * latéral est transformé (translate), ce qui ferait d'un `fixed` placé à
 * l'intérieur un enfant de la barre et non de l'écran.
 */
export function FeuilleInstallation() {
  const ouverte = useFeuilleOuverte()

  useEffect(() => {
    if (!ouverte) return
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && fermerFeuille()
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [ouverte])

  if (!ouverte) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={fermerFeuille}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-installation"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-surface shadow-flottante sm:rounded-2xl"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <header className="flex items-start justify-between gap-3 border-b border-bordure px-5 py-4">
          <div>
            <h2 id="titre-installation" className="text-base font-semibold text-texte">
              Installer CASA CHAMS
            </h2>
            <p className="mt-1 text-sm text-texte-doux">
              L&apos;application s&apos;ouvrira depuis l&apos;écran d&apos;accueil, sans barre d&apos;adresse.
            </p>
          </div>
          <button
            onClick={fermerFeuille}
            aria-label="Fermer"
            className="-mr-2 flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--rayon)] text-texte-doux transition-colors duration-150 hover:bg-surface-appuyee"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </header>

        <ol className="space-y-4 px-5 py-5 text-sm text-texte">
          <Etape numero={1}>
            Touchez <Share className="mx-1 inline h-4 w-4 align-[-2px] text-primaire" aria-hidden />
            <strong className="font-semibold">Partager</strong> dans la barre du navigateur.
          </Etape>
          <Etape numero={2}>
            Choisissez{' '}
            <SquarePlus className="mx-1 inline h-4 w-4 align-[-2px] text-primaire" aria-hidden />
            <strong className="font-semibold">Sur l&apos;écran d&apos;accueil</strong>.
          </Etape>
          <Etape numero={3}>
            Touchez <strong className="font-semibold">Ajouter</strong>.
          </Etape>
        </ol>

        <div className="border-t border-bordure px-5 py-4">
          <Bouton allure="secondaire" onClick={fermerFeuille} className="w-full">
            J&apos;ai compris
          </Bouton>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Etape({ numero, children }: { numero: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primaire-tenue text-xs font-semibold text-primaire"
        aria-hidden
      >
        {numero}
      </span>
      <span className="pt-0.5 leading-relaxed">{children}</span>
    </li>
  )
}
