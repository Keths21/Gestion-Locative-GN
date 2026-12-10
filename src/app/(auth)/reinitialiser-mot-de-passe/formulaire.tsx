'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, LinkIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import { GlypheMarque } from '@/components/marque'
import { createClient } from '@/lib/supabase'
import { cn } from '@/lib/utils'

// Même règle que la page Mon compte : le compte ouvre les données de toute
// une agence.
const LONGUEUR_MIN = 10

const champ = cn(
  'w-full rounded-[var(--rayon)] border border-bordure-forte bg-surface px-3.5',
  'min-h-11 text-sm text-texte transition-colors duration-150',
  'hover:border-texte-faible',
)

/** Messages de Supabase Auth, en anglais, traduits pour ceux qui comptent. */
function messageErreur(code: string | undefined): string {
  if (code === 'same_password') return 'Choisissez un mot de passe différent de l’ancien.'
  if (code === 'weak_password') return 'Ce mot de passe est trop facile à deviner. Choisissez-en un plus long.'
  return 'Le mot de passe n’a pas pu être changé. Réessayez dans un instant.'
}

export function FormulaireReinitialisation({ jeton }: { jeton: string | null }) {
  const router = useRouter()
  const [supabase] = useState(createClient)
  const [nouveau, setNouveau] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState('')
  const [lienInvalide, setLienInvalide] = useState(!jeton)
  // Le jeton ne sert qu'une fois : si le changement échoue après sa
  // vérification (mot de passe refusé), la session est déjà ouverte et le
  // second essai ne doit pas le présenter de nouveau.
  const [sessionOuverte, setSessionOuverte] = useState(false)

  const erreurSaisie =
    nouveau && nouveau.length < LONGUEUR_MIN ? `Au moins ${LONGUEUR_MIN} caractères.`
    : confirmation && confirmation !== nouveau ? 'Les deux saisies ne correspondent pas.'
    : null

  const valider = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!jeton || erreurSaisie || !nouveau || nouveau !== confirmation) return
    setEnCours(true)
    setErreur('')

    if (!sessionOuverte) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: jeton, type: 'recovery' })
      if (error) {
        setEnCours(false)
        setLienInvalide(true)
        return
      }
      setSessionOuverte(true)
    }

    const { error } = await supabase.auth.updateUser({
      password: nouveau,
      // Un mot de passe choisi par son titulaire n'est plus provisoire.
      data: { mot_de_passe_provisoire: false },
    })
    if (error) {
      setEnCours(false)
      setErreur(messageErreur(error.code))
      return
    }

    toast.success('Mot de passe changé. Vous êtes connecté.')
    // Le proxy oriente ensuite selon le statut du compte (en attente, refusé…).
    router.replace('/dashboard')
    router.refresh()
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-fond p-4">
      <div className="w-full max-w-md rounded-[var(--rayon)] border border-bordure bg-surface p-8 shadow-flottante">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 rounded-[var(--rayon)] bg-primaire p-2.5" aria-hidden>
            <GlypheMarque className="h-8 w-8 text-sur-primaire" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-texte">Nouveau mot de passe</h1>
          <p className="mt-1 text-sm text-texte-doux">
            {lienInvalide ? 'Ce lien ne peut plus servir' : 'Choisissez le mot de passe de votre compte'}
          </p>
        </div>

        {lienInvalide ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="flex gap-3 rounded-[var(--rayon)] border border-alerte/20 bg-alerte-tenue px-4 py-3 text-sm text-alerte"
            >
              <LinkIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>
                Ce lien a expiré, a déjà servi ou est incomplet. Un lien ne fonctionne qu&apos;une
                fois, pendant une heure : demandez-en un nouveau.
              </p>
            </div>
            <Link
              href="/mot-de-passe-oublie"
              className={cn(
                'flex min-h-11 w-full items-center justify-center rounded-[var(--rayon)] bg-primaire px-4',
                'text-sm font-semibold text-sur-primaire transition-colors duration-150 hover:bg-primaire-appui',
              )}
            >
              Recevoir un nouveau lien
            </Link>
          </div>
        ) : (
          <form onSubmit={valider} className="space-y-4">
            {erreur && (
              <div
                role="alert"
                className="rounded-[var(--rayon)] border border-danger/20 bg-danger-tenue px-4 py-3 text-sm text-danger"
              >
                {erreur}
              </div>
            )}

            <div>
              <label htmlFor="nouveau" className="mb-1.5 block text-sm font-medium text-texte">
                Nouveau mot de passe
              </label>
              <input
                id="nouveau"
                type="password"
                autoComplete="new-password"
                value={nouveau}
                onChange={(e) => setNouveau(e.target.value)}
                className={champ}
                minLength={LONGUEUR_MIN}
                required
                autoFocus
              />
              <p className="mt-1 text-xs text-texte-doux">Au moins {LONGUEUR_MIN} caractères.</p>
            </div>

            <div>
              <label htmlFor="confirmation" className="mb-1.5 block text-sm font-medium text-texte">
                Confirmation
              </label>
              <input
                id="confirmation"
                type="password"
                autoComplete="new-password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                className={champ}
                required
              />
            </div>

            {erreurSaisie && <p className="text-sm text-danger" role="alert">{erreurSaisie}</p>}

            <button
              type="submit"
              disabled={enCours || !!erreurSaisie || !nouveau || !confirmation}
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center justify-center gap-2',
                'rounded-[var(--rayon)] bg-primaire px-4 text-sm font-semibold text-sur-primaire',
                'transition-colors duration-150 hover:bg-primaire-appui disabled:opacity-50',
              )}
            >
              {enCours && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {enCours ? 'Enregistrement…' : 'Changer le mot de passe'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-primaire hover:underline">
            Retour à la connexion
          </Link>
        </p>
      </div>
    </div>
  )
}
