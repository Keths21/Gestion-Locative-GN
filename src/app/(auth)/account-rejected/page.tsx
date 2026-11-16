'use client'
import { XCircle, LogOut } from 'lucide-react'
import { GlypheMarque } from '@/components/marque'
import { createClient } from '@/lib/supabase'
import { viderTout } from '@/lib/offline/idb'
import { useRouter } from 'next/navigation'

export default function AccountRejectedPage() {
  const router = useRouter()
  const supabase = createClient()

  const handleLogout = async () => {
    // Le magasin hors-ligne survit à la session : il se vide avec elle.
    await viderTout().catch(() => {})
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-danger-tenue to-danger-tenue flex items-center justify-center p-4">
      <div className="bg-surface rounded-2xl shadow-flottante p-8 w-full max-w-md text-center">
        <div className="flex justify-center mb-4">
          <div className="bg-primaire p-2.5 rounded-[var(--rayon)]">
            <GlypheMarque className="h-9 w-9 text-sur-primaire" />
          </div>
        </div>

        <div className="flex justify-center mb-6">
          <div className="bg-danger-tenue p-4 rounded-full">
            <XCircle className="h-10 w-10 text-danger" />
          </div>
        </div>

        <h2 className="text-xl font-bold text-texte mb-2">
          Accès refusé
        </h2>
        <p className="text-texte-doux text-sm mb-8">
          Votre demande d&apos;accès à la plateforme a été refusée par l&apos;administrateur. Contactez le support pour plus d&apos;informations.
        </p>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 mx-auto text-sm text-texte-faible hover:text-danger transition"
        >
          <LogOut className="h-4 w-4" />
          Se déconnecter
        </button>
      </div>
    </div>
  )
}
