'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react'
import { GlypheMarque } from '@/components/marque'
import { cn } from '@/lib/utils'

const champ = cn(
  'w-full rounded-[var(--rayon)] border border-bordure-forte bg-surface px-3.5',
  'min-h-11 text-sm text-texte transition-colors duration-150',
  'hover:border-texte-faible',
)

/**
 * Mot de passe oublié — demande du lien.
 *
 * La réponse est la même que l'adresse ait un compte ou non : la page ne doit
 * pas servir à savoir qui est client.
 */
export default function MotDePasseOubliePage() {
  const [email, setEmail] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState('')
  const [envoye, setEnvoye] = useState(false)

  const demander = async (e: React.FormEvent) => {
    e.preventDefault()
    setEnCours(true)
    setErreur('')
    try {
      const res = await fetch('/api/auth/mot-de-passe-oublie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setErreur(data?.error || 'La demande n’a pas abouti. Réessayez dans un instant.')
        return
      }
      setEnvoye(true)
    } catch {
      setErreur('Connexion impossible. Vérifiez votre réseau et réessayez.')
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-fond p-4">
      <div className="w-full max-w-md rounded-[var(--rayon)] border border-bordure bg-surface p-8 shadow-flottante">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 rounded-[var(--rayon)] bg-primaire p-2.5" aria-hidden>
            <GlypheMarque className="h-8 w-8 text-sur-primaire" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-texte">Mot de passe oublié</h1>
          <p className="mt-1 text-sm text-texte-doux">
            {envoye
              ? 'Consultez votre boîte de réception'
              : 'Recevez un lien pour en choisir un nouveau'}
          </p>
        </div>

        {envoye ? (
          <div role="status" className="space-y-4">
            <div className="flex gap-3 rounded-[var(--rayon)] bg-primaire-tenue px-4 py-3 text-sm text-primaire">
              <MailCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <p>
                Si un compte CASA CHAMS correspond à <strong className="font-semibold break-all">{email}</strong>,
                un lien vient d&apos;y être envoyé. Il expire au bout d&apos;une heure.
              </p>
            </div>
            <p className="text-sm text-texte-doux">
              Rien reçu au bout de quelques minutes ? Regardez dans les courriers indésirables, ou
              vérifiez l&apos;adresse et{' '}
              <button
                type="button"
                onClick={() => setEnvoye(false)}
                className="cursor-pointer font-medium text-primaire hover:underline"
              >
                refaites la demande
              </button>
              .
            </p>
          </div>
        ) : (
          <form onSubmit={demander} className="space-y-4">
            {erreur && (
              <div
                role="alert"
                className="rounded-[var(--rayon)] border border-danger/20 bg-danger-tenue px-4 py-3 text-sm text-danger"
              >
                {erreur}
              </div>
            )}

            <div>
              <label htmlFor="courriel" className="mb-1.5 block text-sm font-medium text-texte">
                Email du compte
              </label>
              <input
                id="courriel"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={champ}
                placeholder="votre@email.com"
                required
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={enCours}
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center justify-center gap-2',
                'rounded-[var(--rayon)] bg-primaire px-4 text-sm font-semibold text-sur-primaire',
                'transition-colors duration-150 hover:bg-primaire-appui disabled:opacity-50',
              )}
            >
              {enCours && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {enCours ? 'Envoi…' : 'Envoyer le lien'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-1.5 font-medium text-primaire hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Retour à la connexion
          </Link>
        </p>
      </div>
    </div>
  )
}
