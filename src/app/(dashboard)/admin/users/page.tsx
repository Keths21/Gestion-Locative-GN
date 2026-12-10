'use client'
import { useEffect, useState } from 'react'
import { CheckCircle, XCircle, Clock, Users, RotateCcw, Shield, CalendarPlus, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { Bouton, Carte, EnTetePage, Pastille } from '@/components/ui'
import { cn } from '@/lib/utils'

interface Profile {
  id: string
  full_name: string | null
  email: string | null
  role: string
  status: string
  rejection_reason: string | null
  created_at: string
  // Accès de l'agence que ce compte possède. null pour un collaborateur, qui
  // dépend de l'agence qui l'a invité.
  acces: {
    organisation_id: string
    jusqu_au: string | null
    actif: boolean
    a_deja_paye: boolean
  } | null
}

// Valeurs transmises telles quelles à l'API, qui n'accepte que celles-ci.
const DUREES = [
  { valeur: '7 days', libelle: '7 jours' },
  { valeur: '1 month', libelle: '1 mois' },
  { valeur: '3 months', libelle: '3 mois' },
  { valeur: '1 year', libelle: '1 an' },
] as const

type Choix = (typeof DUREES)[number]['valeur'] | 'date'

const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

// Fin de journée en temps universel : c'est l'heure de Conakry (GMT, sans
// heure d'été), donc l'accès court jusqu'au soir du jour choisi.
const finDeJournee = (jour: string) => `${jour}T23:59:59Z`

const demain = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Échéance affichée avant validation. Indicative : la base fait foi, et la
 * renvoie après coup. Une durée part de l'échéance actuelle si elle n'est pas
 * passée — même règle que accorder_acces().
 */
function echeancePrevue(actuelle: string | null, choix: Choix, jour: string): Date | null {
  if (choix === 'date') return jour ? new Date(finDeJournee(jour)) : null
  const d = new Date(Math.max(Date.now(), actuelle ? Date.parse(actuelle) : 0))
  if (choix === '7 days') d.setDate(d.getDate() + 7)
  else if (choix === '1 month') d.setMonth(d.getMonth() + 1)
  else if (choix === '3 months') d.setMonth(d.getMonth() + 3)
  else d.setFullYear(d.getFullYear() + 1)
  return d
}

const statusConfig = {
  pending: { label: 'En attente', icon: Clock, className: 'bg-alerte-tenue text-alerte' },
  approved: { label: 'Approuvé', icon: CheckCircle, className: 'bg-succes-tenue text-succes' },
  rejected: { label: 'Refusé', icon: XCircle, className: 'bg-danger-tenue text-danger' },
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending')
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [rejectModal, setRejectModal] = useState<{ userId: string; name: string } | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [prolongation, setProlongation] = useState<Profile | null>(null)
  const [choix, setChoix] = useState<Choix>('1 month')
  const [jour, setJour] = useState('')
  const [motif, setMotif] = useState('')
  const [envoiProlongation, setEnvoiProlongation] = useState(false)
  // Une liste vide et un appel en échec se ressemblent à l'écran. On distingue
  // les deux, faute de quoi une panne de configuration passe pour « aucun
  // utilisateur » — ce qui s'est produit après la séparation des bases.
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    fetchUsers()
  }, [])

  const fetchUsers = async () => {
    setLoading(true)
    setErreur(null)
    try {
      const res = await fetch('/api/admin/users')
      const data = await res.json()
      if (!res.ok) {
        const message = data?.error || `La liste n'a pas pu être chargée (${res.status}).`
        setErreur(message)
        toast.error(message)
        setUsers([])
      } else {
        setUsers(data.users || [])
      }
    } catch {
      const message = 'La liste des utilisateurs est injoignable.'
      setErreur(message)
      toast.error(message)
      setUsers([])
    } finally {
      setLoading(false)
    }
  }

  const updateStatus = async (userId: string, status: 'approved' | 'rejected' | 'pending', rejection_reason?: string) => {
    setActionLoading(userId)
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, status, rejection_reason }),
    })

    if (res.ok) {
      toast.success(
        status === 'approved' ? 'Utilisateur approuvé' :
        status === 'rejected' ? 'Utilisateur refusé' : 'Statut mis à jour'
      )
      await fetchUsers()
    } else {
      toast.error('Erreur lors de la mise à jour')
    }
    setActionLoading(null)
    setRejectModal(null)
    setRejectReason('')
  }

  const ouvrirProlongation = (user: Profile) => {
    setProlongation(user)
    setChoix('1 month')
    setJour('')
    setMotif('')
  }

  const prolonger = async () => {
    if (!prolongation?.acces) return
    setEnvoiProlongation(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organisationId: prolongation.acces.organisation_id,
          ...(choix === 'date' ? { jusquAu: finDeJournee(jour) } : { duree: choix }),
          motif: motif.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(data?.error || "L'accès n'a pas pu être prolongé.")
        return
      }
      toast.success(`Accès ouvert jusqu'au ${formatDate(data.jusqu_au)}`)
      setProlongation(null)
      await fetchUsers()
    } catch {
      toast.error("L'accès n'a pas pu être prolongé.")
    } finally {
      setEnvoiProlongation(false)
    }
  }

  const prevue = prolongation ? echeancePrevue(prolongation.acces?.jusqu_au ?? null, choix, jour) : null

  const filtered = filter === 'all' ? users : users.filter(u => u.status === filter)
  const counts = {
    all: users.length,
    pending: users.filter(u => u.status === 'pending').length,
    approved: users.filter(u => u.status === 'approved').length,
    rejected: users.filter(u => u.status === 'rejected').length,
  }

  return (
    <div className="space-y-6">
      <EnTetePage
        titre="Gestion des utilisateurs"
        sous="Validez les demandes d'accès et prolongez celui des agences"
      />

      {/* Filtres — une rangée qui défile au doigt sur téléphone */}
      <div className="sans-barre -mx-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {(['pending', 'all', 'approved', 'rejected'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-lg text-sm font-medium transition flex items-center gap-2 ${
              filter === f
                ? 'bg-primaire text-white'
                : 'bg-surface text-texte-doux border border-bordure hover:bg-surface-appuyee'
            }`}
          >
            {f === 'pending' && <Clock className="h-4 w-4" />}
            {f === 'approved' && <CheckCircle className="h-4 w-4" />}
            {f === 'rejected' && <XCircle className="h-4 w-4" />}
            {f === 'all' && <Users className="h-4 w-4" />}
            {f === 'pending' ? 'En attente' : f === 'all' ? 'Tous' : f === 'approved' ? 'Approuvés' : 'Refusés'}
            <span className={`px-1.5 py-0.5 rounded-full text-xs ${
              filter === f ? 'bg-surface/20' : 'bg-surface-appuyee'
            }`}>
              {counts[f]}
            </span>
          </button>
        ))}
      </div>

      {/* Tableau */}
      <Carte className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-texte-faible">
            <div className="animate-spin h-6 w-6 border-2 border-primaire border-t-transparent rounded-full mr-3" />
            Chargement...
          </div>
        ) : erreur ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <XCircle className="h-10 w-10 mb-3 text-danger opacity-70" />
            <p className="text-sm font-medium text-danger">Liste indisponible</p>
            <p className="text-sm text-texte-doux mt-1 max-w-lg">{erreur}</p>
            <button onClick={fetchUsers}
              className="mt-4 flex items-center gap-2 text-sm text-texte-doux border border-bordure px-4 py-2 rounded-[var(--rayon)] hover:bg-surface-appuyee transition">
              <RotateCcw className="h-4 w-4" /> Réessayer
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-texte-faible">
            <Users className="h-10 w-10 mb-3 opacity-40" />
            <p className="text-sm">Aucun utilisateur dans cette catégorie</p>
          </div>
        ) : (
          // Sous 1280 px, chaque ligne devient une fiche (mêmes éléments, mis
          // en bloc) : le tableau demande ~900 px, et les boutons Approuver /
          // Refuser n'étaient atteignables qu'en faisant défiler de côté —
          // y compris à 1024, où la barre latérale ne laisse que 720 px.
          <div className="overflow-x-auto">
            <table className="block w-full xl:table">
              <thead className="hidden xl:table-header-group">
                <tr className="border-b border-bordure bg-surface-appuyee">
                  <th className="text-left px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Utilisateur</th>
                  <th className="text-left px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Rôle</th>
                  <th className="text-left px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Statut</th>
                  <th className="text-left px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Accès</th>
                  <th className="text-left px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Inscrit le</th>
                  <th className="text-right px-6 py-3 text-xs font-medium text-texte-doux uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-bordure xl:table-row-group">
                {filtered.map((user) => {
                  const cfg = statusConfig[user.status as keyof typeof statusConfig]
                  const Icon = cfg?.icon ?? Clock
                  return (
                    <tr key={user.id} className="block px-4 py-3.5 hover:bg-surface-appuyee transition-colors xl:table-row xl:p-0">
                      <td className="block xl:table-cell xl:px-6 xl:py-4">
                        <div className="font-medium text-texte">{user.full_name || '—'}</div>
                        <div className="text-sm text-texte-faible break-all xl:break-normal">{user.email}</div>
                      </td>
                      <td className="mr-2 mt-2 inline-block align-top xl:mr-0 xl:mt-0 xl:table-cell xl:align-middle xl:px-6 xl:py-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium ${
                          user.role === 'admin' ? 'bg-info-tenue text-info' : 'bg-surface-appuyee text-texte-doux'
                        }`}>
                          {user.role === 'admin' ? <Shield className="h-3 w-3" /> : null}
                          {user.role === 'admin' ? 'Admin' : 'Utilisateur'}
                        </span>
                      </td>
                      <td className="mr-2 mt-2 inline-block align-top xl:mr-0 xl:mt-0 xl:table-cell xl:align-middle xl:px-6 xl:py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${cfg?.className}`}>
                          <Icon className="h-3.5 w-3.5" />
                          {cfg?.label}
                        </span>
                        {user.rejection_reason && (
                          <p className="text-xs text-texte-faible mt-1 max-w-xs">{user.rejection_reason}</p>
                        )}
                      </td>
                      <td className="mr-2 mt-2 inline-block align-top xl:mr-0 xl:mt-0 xl:table-cell xl:align-middle xl:px-6 xl:py-4">
                        {user.role === 'admin' ? (
                          // L'administrateur n'est jamais bloqué par l'abonnement.
                          <span className="text-xs text-texte-faible">Sans limite</span>
                        ) : user.acces?.jusqu_au ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 xl:block">
                            <Pastille ton={user.acces.actif ? 'succes' : 'danger'}>
                              {user.acces.actif ? 'Actif' : 'Expiré'}
                            </Pastille>
                            <p className="text-xs text-texte-faible xl:mt-1">
                              {user.acces.actif ? "jusqu'au " : 'depuis le '}
                              {formatDate(user.acces.jusqu_au)}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-texte-faible">
                            {user.acces ? 'Aucun abonnement' : 'Collaborateur'}
                          </span>
                        )}
                      </td>
                      <td className="mt-2 inline-block align-top text-sm text-texte-faible xl:mt-0 xl:table-cell xl:align-middle xl:px-6 xl:py-4">
                        <span className="xl:hidden">Inscrit le </span>
                        {new Date(user.created_at).toLocaleDateString('fr-FR')}
                      </td>
                      <td className="block xl:table-cell xl:px-6 xl:py-4">
                        {user.role !== 'admin' && (
                          <div className="mt-3 flex items-center gap-2 xl:mt-0 xl:justify-end">
                            {user.acces && (
                              <button
                                onClick={() => ouvrirProlongation(user)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-primaire-tenue text-primaire hover:bg-primaire/10 rounded-lg text-xs font-medium transition"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" aria-hidden />
                                Prolonger
                              </button>
                            )}
                            {user.status !== 'approved' && (
                              <button
                                onClick={() => updateStatus(user.id, 'approved')}
                                disabled={actionLoading === user.id}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-succes-tenue text-succes hover:bg-succes-tenue rounded-lg text-xs font-medium transition disabled:opacity-50"
                              >
                                <CheckCircle className="h-3.5 w-3.5" />
                                Approuver
                              </button>
                            )}
                            {user.status !== 'rejected' && (
                              <button
                                onClick={() => setRejectModal({ userId: user.id, name: user.full_name || user.email || '' })}
                                disabled={actionLoading === user.id}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-danger-tenue text-danger hover:bg-danger-tenue rounded-lg text-xs font-medium transition disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Refuser
                              </button>
                            )}
                            {user.status !== 'pending' && (
                              <button
                                onClick={() => updateStatus(user.id, 'pending')}
                                disabled={actionLoading === user.id}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-appuyee text-texte-doux hover:bg-surface-appuyee rounded-lg text-xs font-medium transition disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      {/* Modal de refus */}
      {rejectModal && (
        <div className="fixed inset-0 bg-black/50 z-[1300] flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl shadow-flottante p-6 w-full max-w-md">
            <h3 className="text-lg font-bold text-texte mb-1">Refuser l&apos;accès</h3>
            <p className="text-sm text-texte-doux mb-4">
              Motif du refus pour <span className="font-medium text-texte">{rejectModal.name}</span> (optionnel)
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex: Informations insuffisantes, doublon..."
              className="w-full px-3 py-2 border border-bordure rounded-lg text-sm resize-none focus:ring-2 focus:ring-danger outline-none"
              rows={3}
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => { setRejectModal(null); setRejectReason('') }}
                className="flex-1 px-4 py-2 border border-bordure text-texte-doux rounded-lg text-sm hover:bg-surface-appuyee transition"
              >
                Annuler
              </button>
              <button
                onClick={() => updateStatus(rejectModal.userId, 'rejected', rejectReason || undefined)}
                disabled={actionLoading === rejectModal.userId}
                className="flex-1 px-4 py-2 bg-danger text-white rounded-lg text-sm hover:brightness-110 transition disabled:opacity-50"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prolongation de l'accès — feuille en bas sur téléphone, centrée sinon */}
      {prolongation?.acces && (
        <div
          className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onClick={() => !envoiProlongation && setProlongation(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titre-prolongation"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-surface shadow-flottante sm:rounded-2xl"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <header className="flex items-start justify-between gap-3 border-b border-bordure px-5 py-4">
              <div className="min-w-0">
                <h2 id="titre-prolongation" className="text-base font-semibold text-texte">
                  Prolonger l&apos;accès
                </h2>
                <p className="mt-1 truncate text-sm text-texte-doux">
                  {prolongation.full_name || prolongation.email}
                  {prolongation.acces.jusqu_au && (
                    <>
                      {' · '}
                      {prolongation.acces.actif ? "actif jusqu'au " : 'expiré depuis le '}
                      {formatDate(prolongation.acces.jusqu_au)}
                    </>
                  )}
                </p>
              </div>
              <button
                onClick={() => setProlongation(null)}
                disabled={envoiProlongation}
                aria-label="Fermer"
                className="-mr-2 flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--rayon)] text-texte-doux transition-colors duration-150 hover:bg-surface-appuyee"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <div className="space-y-5 overflow-y-auto px-5 py-5">
              <p className="text-sm text-texte-doux">
                Toute l&apos;agence en profite : le propriétaire et ses collaborateurs retrouvent
                leurs droits d&apos;écriture, chacun dans les limites des siens.
              </p>

              <fieldset>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-texte-doux">
                  Durée
                </legend>
                <div className="flex flex-wrap gap-2">
                  {[...DUREES, { valeur: 'date' as const, libelle: 'Date précise' }].map((d) => (
                    <button
                      key={d.valeur}
                      type="button"
                      aria-pressed={choix === d.valeur}
                      onClick={() => setChoix(d.valeur)}
                      className={cn(
                        'min-h-11 cursor-pointer rounded-[var(--rayon)] border px-4 text-sm font-medium transition-colors duration-150',
                        choix === d.valeur
                          ? 'border-primaire bg-primaire text-sur-primaire'
                          : 'border-bordure-forte bg-surface text-texte-doux hover:bg-surface-appuyee',
                      )}
                    >
                      {d.libelle}
                    </button>
                  ))}
                </div>
              </fieldset>

              {choix === 'date' && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-texte">Accès jusqu&apos;au</span>
                  <input
                    type="date"
                    min={demain()}
                    value={jour}
                    onChange={(e) => setJour(e.target.value)}
                    className="w-full rounded-[var(--rayon)] border border-bordure-forte px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primaire"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-texte">
                  Motif <span className="font-normal text-texte-faible">(facultatif)</span>
                </span>
                <textarea
                  value={motif}
                  onChange={(e) => setMotif(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Geste commercial, règlement reçu en espèces…"
                  className="w-full resize-none rounded-[var(--rayon)] border border-bordure-forte px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primaire"
                />
              </label>

              {prevue && (
                <p className="rounded-[var(--rayon)] bg-primaire-tenue px-4 py-3 text-sm text-primaire">
                  Nouvel accès jusqu&apos;au <strong className="font-semibold">{formatDate(prevue)}</strong>
                </p>
              )}
            </div>

            <footer className="flex gap-3 border-t border-bordure px-5 py-4">
              <Bouton
                allure="secondaire"
                className="flex-1"
                onClick={() => setProlongation(null)}
                disabled={envoiProlongation}
              >
                Annuler
              </Bouton>
              <Bouton
                icone={CalendarPlus}
                className="flex-1"
                onClick={prolonger}
                disabled={envoiProlongation || !prevue}
              >
                {envoiProlongation ? 'Enregistrement…' : 'Prolonger'}
              </Bouton>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
