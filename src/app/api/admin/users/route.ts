import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { configSupabaseServeur } from '@/lib/config-supabase'
import { echapperHtml } from '@/lib/html'

// Construit à l'appel, jamais au chargement du module : le constructeur lève
// quand la clé manque, et Next importe cette route pendant la construction pour
// en collecter les métadonnées. Au chargement, l'absence de clé ferait donc
// échouer la construction de l'image — là où un secret d'exécution n'a rien à
// faire. Même façon de procéder que lib/envoi.ts.
function clientResend() {
  const cle = process.env.RESEND_API_KEY
  if (!cle) throw new Error('RESEND_API_KEY non configurée')
  return new Resend(cle)
}

// Même façon de procéder que clientResend() ci-dessus : on nomme la variable
// manquante plutôt que de laisser passer un `undefined`.
//
// Sans cette vérification, supabase-js lève « supabaseKey is required » — un
// message qui ne dit ni quelle clé, ni où la poser. C'est exactement ce qui
// s'est produit en recette après la séparation des bases : la page
// d'administration se vidait sans que rien n'explique pourquoi.
function createAdminClient() {
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!cle) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY non configurée : administration des comptes ' +
        "indisponible sur cet environnement. La clé se trouve dans le tableau de " +
        'bord Supabase du projet visé, Settings → API → service_role.'
    )
  }
  return createSupabaseClient(
    configSupabaseServeur().url,
    cle,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

/** Erreur de la base : détaillée dans les journaux, neutre dans la réponse. */
function echecBase(error: { message: string; code?: string }) {
  console.error('[admin/users]', error.code, error.message)
  return NextResponse.json({ error: 'Opération impossible pour le moment.' }, { status: 500 })
}

/**
 * Identifiant de l'administrateur connecté, ou null. Renvoie l'identifiant
 * plutôt qu'un booléen : la prolongation d'accès consigne qui l'a accordée.
 */
async function checkIsAdmin(request: NextRequest): Promise<string | null> {
  const { url, cleAnon } = configSupabaseServeur()
  const supabase = createServerClient(
    url,
    cleAnon,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll() {},
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  return profile?.role === 'admin' ? user.id : null
}

// Adresse publique de l'environnement, pour les liens des courriels.
//
// Volontairement SANS le préfixe NEXT_PUBLIC_, et il ne faut pas le rétablir
// « par cohérence » : Next remplace les NEXT_PUBLIC_* par leur valeur au moment
// de la construction. Préfixée, cette adresse serait figée dans l'image Docker,
// et l'image validée en recette enverrait des liens vers dev.casachams.com une
// fois promue en production. Sans préfixe, elle est lue au démarrage, ce qui
// permet à une même image de servir les deux environnements.
//
// Ce code ne tourne que côté serveur : le navigateur n'a jamais besoin de la lire.
function adresseApplication(): string {
  return process.env.APP_URL || 'https://casachams.com'
}

function buildApprovalEmail(name: string): string {
  return `
    <!DOCTYPE html>
    <html lang="fr">
    <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="font-family:Arial,sans-serif;background:#f9fafb;margin:0;padding:20px">
      <div style="max-width:560px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.07)">

        <div style="background:#2563eb;padding:32px;text-align:center">
          <h1 style="color:white;margin:0;font-size:22px">CASA CHAMS</h1>
          <p style="color:#bfdbfe;margin:8px 0 0;font-size:14px">Gestion Locative</p>
        </div>

        <div style="padding:32px">
          <div style="text-align:center;margin-bottom:24px">
            <div style="display:inline-block;background:#dcfce7;border-radius:50%;padding:16px;margin-bottom:12px">
              <span style="font-size:32px">✓</span>
            </div>
            <h2 style="margin:0;color:#15803d;font-size:20px">Accès approuvé !</h2>
          </div>

          <p style="color:#374151;font-size:15px">Bonjour <strong>${echapperHtml(name)}</strong>,</p>
          <p style="color:#6b7280;font-size:14px;line-height:1.7">
            Votre demande d'accès à la plateforme <strong>CASA CHAMS</strong> a été approuvée par l'administrateur.
            Vous pouvez dès maintenant vous connecter et utiliser toutes les fonctionnalités.
          </p>

          <div style="text-align:center;margin:32px 0">
            <a href="${adresseApplication()}/login"
               style="display:inline-block;background:#2563eb;color:white;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px">
              Se connecter
            </a>
          </div>

          <p style="color:#9ca3af;font-size:13px;text-align:center;margin:0">
            Si vous avez des questions, contactez-nous à <a href="mailto:support@casachams.com" style="color:#2563eb">support@casachams.com</a>
          </p>
        </div>

        <div style="background:#f9fafb;padding:16px 32px;border-top:1px solid #e5e7eb">
          <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center">
            CASA CHAMS · Gestion Locative · Guinée
          </p>
        </div>
      </div>
    </body>
    </html>
  `
}

function buildRejectionEmail(name: string, reason?: string): string {
  return `
    <!DOCTYPE html>
    <html lang="fr">
    <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="font-family:Arial,sans-serif;background:#f9fafb;margin:0;padding:20px">
      <div style="max-width:560px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.07)">

        <div style="background:#2563eb;padding:32px;text-align:center">
          <h1 style="color:white;margin:0;font-size:22px">CASA CHAMS</h1>
          <p style="color:#bfdbfe;margin:8px 0 0;font-size:14px">Gestion Locative</p>
        </div>

        <div style="padding:32px">
          <div style="text-align:center;margin-bottom:24px">
            <div style="display:inline-block;background:#fee2e2;border-radius:50%;padding:16px;margin-bottom:12px">
              <span style="font-size:32px">✕</span>
            </div>
            <h2 style="margin:0;color:#dc2626;font-size:20px">Demande d'accès refusée</h2>
          </div>

          <p style="color:#374151;font-size:15px">Bonjour <strong>${echapperHtml(name)}</strong>,</p>
          <p style="color:#6b7280;font-size:14px;line-height:1.7">
            Votre demande d'accès à la plateforme <strong>CASA CHAMS</strong> n'a pas pu être approuvée.
          </p>

          ${reason ? `
          <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin:20px 0">
            <p style="margin:0;color:#991b1b;font-size:13px">
              <strong>Motif :</strong> ${echapperHtml(reason)}
            </p>
          </div>
          ` : ''}

          <p style="color:#6b7280;font-size:14px;line-height:1.7">
            Pour toute question ou demande de révision, n'hésitez pas à nous contacter directement.
          </p>

          <p style="color:#9ca3af;font-size:13px;text-align:center;margin-top:24px">
            Contactez-nous : <a href="mailto:support@casachams.com" style="color:#2563eb">support@casachams.com</a>
          </p>
        </div>

        <div style="background:#f9fafb;padding:16px 32px;border-top:1px solid #e5e7eb">
          <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center">
            CASA CHAMS · Gestion Locative · Guinée
          </p>
        </div>
      </div>
    </body>
    </html>
  `
}

export async function GET(request: NextRequest) {
  if (!await checkIsAdmin(request)) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
  }

  // Une configuration absente n'est pas une panne : elle se dit, plutôt que de
  // renvoyer un 500 muet qui laisse la page vide sans raison apparente.
  let admin
  try {
    admin = createAdminClient()
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Configuration manquante' },
      { status: 503 }
    )
  }

  const [profils, proprietaires, abonnements] = await Promise.all([
    admin.from('profiles').select('*').order('created_at', { ascending: false }),
    admin.from('membres').select('user_id, organisation_id').eq('role', 'proprietaire').order('cree_le'),
    admin.from('abonnements').select('organisation_id, acces_jusqu_au, a_deja_paye'),
  ])

  const erreur = profils.error ?? proprietaires.error ?? abonnements.error
  if (erreur) return echecBase(erreur)

  // L'accès appartient à l'agence : on le rattache à son propriétaire. Un
  // collaborateur n'en a pas en propre, il dépend de l'agence qui l'invite.
  // Même règle que etat_abonnement() : la première agence possédée compte.
  const agenceDe = new Map<string, string>()
  for (const m of proprietaires.data ?? []) {
    if (!agenceDe.has(m.user_id)) agenceDe.set(m.user_id, m.organisation_id)
  }
  const abonnementDe = new Map((abonnements.data ?? []).map((a) => [a.organisation_id, a]))
  const maintenant = Date.now()

  const users = (profils.data ?? []).map((p) => {
    const organisation = agenceDe.get(p.id)
    const abonnement = organisation ? abonnementDe.get(organisation) : undefined
    return {
      ...p,
      acces: organisation
        ? {
            organisation_id: organisation,
            jusqu_au: abonnement?.acces_jusqu_au ?? null,
            actif: abonnement ? Date.parse(abonnement.acces_jusqu_au) > maintenant : false,
            a_deja_paye: abonnement?.a_deja_paye ?? false,
          }
        : null,
    }
  })

  return NextResponse.json({ users })
}

// Durées proposées par l'interface. Liste fermée : la valeur part telle quelle
// vers Postgres comme intervalle, rien d'autre ne doit pouvoir passer.
const DUREES = ['7 days', '1 month', '3 months', '1 year'] as const

/**
 * Prolonge l'accès d'une agence : soit d'une durée, comptée à partir de
 * l'échéance actuelle si elle n'est pas passée, soit jusqu'à une date précise.
 * Voir accorder_acces() dans supabase/migrations/20261210100000.
 */
export async function POST(request: NextRequest) {
  const adminId = await checkIsAdmin(request)
  if (!adminId) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const organisationId: unknown = body?.organisationId
  const duree: unknown = body?.duree
  const jusquAu: unknown = body?.jusquAu
  const motif: unknown = body?.motif

  const dureeValide = typeof duree === 'string' && (DUREES as readonly string[]).includes(duree)
  const dateValide = typeof jusquAu === 'string' && !Number.isNaN(Date.parse(jusquAu))

  if (typeof organisationId !== 'string' || dureeValide === dateValide) {
    return NextResponse.json({ error: 'Données invalides' }, { status: 400 })
  }
  if (dateValide && Date.parse(jusquAu as string) <= Date.now()) {
    return NextResponse.json({ error: 'La date doit être dans le futur.' }, { status: 400 })
  }

  let admin
  try {
    admin = createAdminClient()
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Configuration manquante' },
      { status: 503 }
    )
  }

  const { data, error } = await admin.rpc('accorder_acces', {
    p_organisation: organisationId,
    p_admin: adminId,
    p_duree: dureeValide ? duree : null,
    p_jusqu_au: dateValide ? jusquAu : null,
    p_motif: typeof motif === 'string' ? motif.slice(0, 500) : null,
  })

  if (error) return echecBase(error)
  return NextResponse.json({ jusqu_au: data })
}

export async function PATCH(request: NextRequest) {
  if (!await checkIsAdmin(request)) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
  }

  const body = await request.json()
  const { userId, status, rejection_reason } = body

  if (!userId || !['approved', 'rejected', 'pending'].includes(status)) {
    return NextResponse.json({ error: 'Données invalides' }, { status: 400 })
  }

  const admin = createAdminClient()

  // Récupérer le profil avant de mettre à jour pour avoir email et nom
  const { data: profile } = await admin
    .from('profiles')
    .select('email, full_name')
    .eq('id', userId)
    .single()

  const { error } = await admin
    .from('profiles')
    .update({
      status,
      rejection_reason: status === 'rejected' ? (rejection_reason ?? null) : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)

  if (error) return echecBase(error)

  // Envoyer l'email de notification si statut approuvé ou refusé
  if (profile?.email && (status === 'approved' || status === 'rejected')) {
    const name = profile.full_name || profile.email
    try {
      await clientResend().emails.send({
        from: 'CASA CHAMS <noreply@casachams.com>',
        to: profile.email,
        subject: status === 'approved'
          ? 'Votre accès CASA CHAMS a été approuvé'
          : 'Votre demande d\'accès CASA CHAMS',
        html: status === 'approved'
          ? buildApprovalEmail(name)
          : buildRejectionEmail(name, rejection_reason),
      })
    } catch {
      // L'email a échoué mais le statut est déjà mis à jour
    }
  }

  return NextResponse.json({ success: true })
}
