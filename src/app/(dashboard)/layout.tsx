'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Building2, Users, CreditCard,
  FileText, Bell, Settings, LogOut, Menu, X, Shield, Map, LandPlot, HardHat, UserRound
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase'
import { garantirCompte, viderTout } from '@/lib/offline/idb'
import { FournisseurDroits, type EtatDroits } from '@/components/droits'
import { BandeauInstallation, EntreeInstallation, FeuilleInstallation } from '@/components/installation'
import { GlypheMarque } from '@/components/marque'
import { useRouter } from 'next/navigation'

// `domaine` dit de quel droit dépend l'entrée ; `proprietaire` la réserve au
// propriétaire de l'agence. Une entrée sans ni l'un ni l'autre est visible de
// tous. Le masquage n'est qu'un confort : c'est proxy.ts qui interdit.
const navItems = [
  { href: '/dashboard', label: 'Tableau de bord', icon: LayoutDashboard, domaine: 'locatif' },
  { href: '/biens', label: 'Biens', icon: Building2, domaine: 'locatif' },
  { href: '/locataires', label: 'Locataires', icon: Users, domaine: 'locatif' },
  { href: '/paiements', label: 'Paiements', icon: CreditCard, domaine: 'locatif' },
  { href: '/carte', label: 'Carte', icon: Map, domaine: 'foncier' },
  { href: '/parcelles', label: 'Parcelles', icon: LandPlot, domaine: 'foncier' },
  { href: '/chantiers', label: 'Chantiers', icon: HardHat, domaine: 'chantiers' },
  { href: '/documents', label: 'Documents', icon: FileText, domaine: 'locatif' },
  { href: '/relances', label: 'Relances', icon: Bell, domaine: 'locatif' },
  { href: '/parametres', label: 'Paramètres', icon: Settings, proprietaire: true },
] as const


export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  // null tant qu'on ne sait pas : on affiche alors tout le menu plutôt que de
  // le faire clignoter en le reconstruisant sous les yeux de l'utilisateur.
  const [droits, setDroits] = useState<EtatDroits | null>(null)
  // Compte créé par le propriétaire avec un mot de passe tiré au sort
  // (api/collaborateurs) : on invite à le remplacer tant que ce n'est pas fait.
  const [motDePasseProvisoire, setMotDePasseProvisoire] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  // Le changement fait sur /compte doit lever le bandeau sans recharger.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_evt, session) => {
      setMotDePasseProvisoire(session?.user?.user_metadata?.mot_de_passe_provisoire === true)
    })
    return () => subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      setMotDePasseProvisoire(user.user_metadata?.mot_de_passe_provisoire === true)

      // Avant toute lecture locale : le magasin hors-ligne survit à la
      // déconnexion, et servirait sinon les parcelles du compte précédent à
      // celui qui prend sa place sur le même navigateur.
      garantirCompte(user.id).catch(() => {})

      supabase.from('profiles').select('role').eq('id', user.id).single()
        .then(({ data }) => setIsAdmin(data?.role === 'admin'))

      // Rattache les invitations laissées à cette adresse avant l'inscription :
      // sans cet appel, inviter quelqu'un de déjà inscrit resterait sans effet.
      supabase.rpc('lier_invitations_collaborateur').then(() => {
        supabase.rpc('etat_acces').single<EtatDroits>()
          .then(({ data }) => data && setDroits(data))
      })
    })
  }, [])

  const handleLogout = async () => {
    // On purge AVANT de fermer la session : après signOut, un rendu peut
    // repartir et relire le magasin entre-temps.
    await viderTout().catch(() => {})
    await supabase.auth.signOut()
    router.push('/login')
  }

  // La carte occupe tout l'espace : ni marge intérieure, ni défilement.
  const pleinEcran = pathname === '/carte'

  /*
   * Échelle d'empilement de l'application :
   *   Leaflet et ses contrôles      jusqu'à ~800 (imposé par la bibliothèque)
   *   surcouches de la carte        900 – 1000
   *   habillage (en-tête, menu)     1100 – 1200   ← doit rester au-dessus
   *   tiroirs et fenêtres modales   1500 +
   *
   * Le menu était en z-50, donc sous les contrôles de carte : il s'ouvrait
   * bel et bien, mais derrière la carte, et paraissait inaccessible.
   */
  // Une seule définition du lien de navigation, état actif compris : la barre
  // latérale et la section Administration divergeaient auparavant (bleu ici,
  // violet là), ce qui laissait croire à deux natures de navigation.
  const lienNav = (actif: boolean) => cn(
    'flex items-center gap-3 rounded-[var(--rayon)] px-3 text-sm font-medium',
    'transition-colors duration-150 min-h-11',
    actif
      ? 'bg-primaire text-sur-primaire'
      : 'text-texte-doux hover:bg-surface-appuyee hover:text-texte',
  )

  return (
    <div className="flex h-dvh overflow-hidden bg-fond">
      <aside className={cn(
        'fixed inset-y-0 left-0 z-[1200] w-64 border-r border-bordure bg-surface',
        'transform transition-transform duration-300 lg:static lg:inset-auto lg:translate-x-0',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="flex h-full flex-col">
          {/* Marque */}
          <div className="flex items-center justify-between border-b border-bordure p-5">
            <div className="flex items-center gap-2.5">
              <span className="rounded-[var(--rayon)] bg-primaire p-1" aria-hidden>
                <GlypheMarque className="h-6 w-6 text-sur-primaire" />
              </span>
              <div>
                <p className="text-sm font-semibold tracking-tight text-texte">CASA CHAMS</p>
                <p className="text-xs text-texte-faible">Guinée</p>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="cursor-pointer rounded p-1 text-texte-doux hover:bg-surface-appuyee lg:hidden"
              aria-label="Fermer le menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
            {navItems.filter((item) => {
              // Tant que les droits ne sont pas connus, on montre tout : un menu
              // qui se réduit après coup donne l'impression d'un accès retiré.
              if (!droits) return true
              if (droits.est_proprietaire || isAdmin) return true
              if ('proprietaire' in item && item.proprietaire) return false
              if (!('domaine' in item)) return true
              const droit =
                item.domaine === 'locatif' ? droits.droit_locatif
                : item.domaine === 'foncier' ? droits.droit_foncier
                : droits.droit_chantiers
              return droit !== 'aucun'
            }).map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.href
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  // aria-current : le seul indice de la page courante était la
                  // couleur, invisible pour un lecteur d'écran.
                  aria-current={isActive ? 'page' : undefined}
                  className={lienNav(isActive)}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  {item.label}
                </Link>
              )
            })}

            {isAdmin && (
              <>
                <p className="px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-wider text-texte-faible">
                  Administration
                </p>
                <Link
                  href="/admin/users"
                  onClick={() => setSidebarOpen(false)}
                  aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
                  className={lienNav(pathname.startsWith('/admin'))}
                >
                  <Shield className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  Utilisateurs
                </Link>
              </>
            )}
          </nav>

          <div className="space-y-0.5 border-t border-bordure p-3">
            {/* Absente une fois l'application installée. */}
            <EntreeInstallation className={lienNav(false)} onClick={() => setSidebarOpen(false)} />
            {/* Ouvert à tous, collaborateurs compris : Paramètres ne l'est pas. */}
            <Link
              href="/compte"
              onClick={() => setSidebarOpen(false)}
              aria-current={pathname === '/compte' ? 'page' : undefined}
              className={lienNav(pathname === '/compte')}
            >
              <UserRound className="h-[18px] w-[18px] shrink-0" aria-hidden />
              Mon compte
            </Link>
            <button
              onClick={handleLogout}
              className={cn(
                'flex w-full cursor-pointer items-center gap-3 rounded-[var(--rayon)] px-3',
                'min-h-11 text-sm font-medium text-texte-doux',
                'transition-colors duration-150 hover:bg-danger-tenue hover:text-danger',
              )}
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden />
              Déconnexion
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[1150] bg-texte/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* En-tête mobile — au-dessus de la carte, et respectant l'encoche
            de l'écran quand l'application est installée. */}
        <header
          className={cn(
            'relative z-[1100] flex shrink-0 items-center gap-3 lg:hidden',
            'border-b border-bordure bg-surface px-4 pb-3',
          )}
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Ouvrir le menu"
            className="-ml-2 cursor-pointer rounded p-2 text-texte-doux hover:bg-surface-appuyee"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-primaire p-0.5" aria-hidden>
              <GlypheMarque className="h-5 w-5 text-sur-primaire" />
            </span>
            <span className="font-semibold tracking-tight text-texte">CASA CHAMS</span>
          </div>
        </header>

        {motDePasseProvisoire && pathname !== '/compte' && (
          <Link
            href="/compte"
            className="relative z-[1100] shrink-0 border-b border-alerte/20 bg-alerte-tenue px-4 py-2 text-sm text-alerte hover:underline"
          >
            Vous utilisez un mot de passe provisoire. Choisissez le vôtre →
          </Link>
        )}

        {/* Abonnement expiré : l'agence garde la consultation de ses données
            (décision du 11/10/2026), la base refuse toute écriture. L'adminis-
            trateur n'est jamais bloqué, il ne voit donc pas ce bandeau. */}
        {droits?.abonnement_actif === false && !isAdmin && pathname !== '/abonnement' && (
          <Link
            href="/abonnement"
            className="relative z-[1100] shrink-0 border-b border-danger/20 bg-danger-tenue px-4 py-2 text-sm text-danger hover:underline"
          >
            Abonnement expiré : vos données restent consultables, mais rien ne peut être
            ajouté ni modifié. Régler l&apos;abonnement →
          </Link>
        )}

        <BandeauInstallation />

        <main className={cn(
          'min-h-0 flex-1',
          pleinEcran ? 'overflow-hidden' : 'overflow-auto p-5 lg:p-6',
        )}>
          <FournisseurDroits value={droits}>{children}</FournisseurDroits>
        </main>
      </div>

      <FeuilleInstallation />
    </div>
  )
}
