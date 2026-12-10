import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { adresseApplication } from '@/lib/adresse-application'
import { configSupabaseServeur } from '@/lib/config-supabase'
import { envoyerEmail } from '@/lib/envoi'
import { echapperHtml } from '@/lib/html'

/**
 * Mot de passe oublié — envoi du lien de réinitialisation.
 *
 * Le lien est produit ici (generateLink, clé de service) et part par Resend,
 * comme les autres courriels de l'application, plutôt que par le courriel
 * intégré de Supabase : même expéditeur, même charte, même garde d'envoi en
 * recette, et aucune liste d'adresses de redirection à tenir à jour côté
 * Supabase pour chaque environnement.
 *
 * Le lien ne porte que le jeton haché. Il n'est consommé qu'au moment où
 * l'utilisateur valide son nouveau mot de passe (verifyOtp, dans la page) : un
 * antivirus de messagerie qui ouvre les liens pour les inspecter ne le
 * « grille » donc pas.
 *
 * La route est joignable sans session — c'est tout son objet — et le proxy la
 * laisse passer. Ses défenses sont donc ici :
 *  - même réponse, et même durée minimale, que l'adresse existe ou non : on ne
 *    peut pas s'en servir pour savoir qui a un compte ;
 *  - un envoi au plus par adresse toutes les 5 minutes, pour qu'on ne puisse
 *    pas noyer la boîte d'un tiers ;
 *  - un plafond horaire global, qui borne le coût d'un abus.
 *
 * Comme lib/limite-envois.ts, l'état vit en mémoire du processus : un seul
 * conteneur sert chaque environnement.
 */

const corps = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
})

const DELAI_MEME_ADRESSE_MS = 5 * 60_000
const PLAFOND_HORAIRE = 60
const DUREE_MINIMALE_MS = 1_000

const dernierEnvoi = new Map<string, number>()
let fenetreHoraire = { debut: 0, n: 0 }

export async function POST(request: NextRequest) {
  const debut = Date.now()

  const donnees = corps.safeParse(await request.json().catch(() => null))
  if (!donnees.success) {
    return NextResponse.json({ error: 'Adresse électronique invalide.' }, { status: 400 })
  }

  await envoyerLien(donnees.data.email)

  // Une adresse inconnue répond sans rien envoyer, donc plus vite : sans ce
  // délai, le temps de réponse trahirait l'existence du compte.
  const reste = DUREE_MINIMALE_MS - (Date.now() - debut)
  if (reste > 0) await new Promise((r) => setTimeout(r, reste))

  return NextResponse.json({ ok: true })
}

async function envoyerLien(email: string) {
  const maintenant = Date.now()

  if (dernierEnvoi.size > 1000) {
    for (const [cle, t] of dernierEnvoi) {
      if (maintenant - t > DELAI_MEME_ADRESSE_MS) dernierEnvoi.delete(cle)
    }
  }
  const dernier = dernierEnvoi.get(email)
  if (dernier && maintenant - dernier < DELAI_MEME_ADRESSE_MS) return

  if (maintenant - fenetreHoraire.debut > 3_600_000) fenetreHoraire = { debut: maintenant, n: 0 }
  if (fenetreHoraire.n >= PLAFOND_HORAIRE) {
    console.warn('[mot-de-passe-oublie] plafond horaire atteint, demande ignorée')
    return
  }

  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!cle) {
    console.error('[mot-de-passe-oublie] SUPABASE_SERVICE_ROLE_KEY non configurée')
    return
  }
  const admin = createSupabaseClient(configSupabaseServeur().url, cle, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })
  const jeton = data?.properties?.hashed_token
  if (error || !jeton) {
    // Adresse inconnue : le cas ordinaire, on n'en dit rien à personne.
    if (error && error.status !== 404) {
      console.error('[mot-de-passe-oublie]', error.code, error.message)
    }
    return
  }

  // Compté AVANT l'envoi : deux demandes simultanées ne partent pas toutes deux.
  dernierEnvoi.set(email, maintenant)
  fenetreHoraire.n++

  const lien = `${adresseApplication()}/reinitialiser-mot-de-passe?token_hash=${encodeURIComponent(jeton)}`
  const nom = typeof data.user?.user_metadata?.full_name === 'string' ? data.user.user_metadata.full_name : ''

  const resultat = await envoyerEmail({
    destinataire: email,
    sujet: 'Réinitialiser votre mot de passe CASA CHAMS',
    html: courriel(nom, lien),
  })

  if (!resultat.ok) {
    // Un échec ne doit pas bloquer une nouvelle tentative pendant 5 minutes.
    dernierEnvoi.delete(email)
    fenetreHoraire.n--
    console.error(
      '[mot-de-passe-oublie]',
      resultat.bloque ? "bloqué par la garde d'envoi" : resultat.erreur,
    )
  }
}

function courriel(nom: string, lien: string): string {
  const salutation = nom ? `Bonjour <strong>${echapperHtml(nom)}</strong>,` : 'Bonjour,'
  return `
    <!DOCTYPE html>
    <html lang="fr">
    <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="font-family:Arial,sans-serif;background:#f8fafc;margin:0;padding:20px">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">

        <div style="background:#0f766e;padding:28px 32px;text-align:center">
          <h1 style="color:#ffffff;margin:0;font-size:20px;letter-spacing:0.5px">CASA CHAMS</h1>
          <p style="color:#ccfbf1;margin:6px 0 0;font-size:13px">Gestion locative</p>
        </div>

        <div style="padding:32px">
          <p style="color:#0f172a;font-size:15px;margin:0 0 16px">${salutation}</p>
          <p style="color:#475569;font-size:14px;line-height:1.7;margin:0">
            Une demande de réinitialisation du mot de passe de votre compte
            <strong>CASA CHAMS</strong> vient d'être faite. Pour choisir un nouveau mot de passe,
            ouvrez le lien ci-dessous.
          </p>

          <div style="text-align:center;margin:32px 0">
            <a href="${lien}"
               style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:8px;font-weight:600;font-size:15px">
              Choisir un nouveau mot de passe
            </a>
          </div>

          <p style="color:#475569;font-size:13px;line-height:1.7;margin:0 0 12px">
            Ce lien ne sert qu'une fois et expire au bout d'une heure.
          </p>
          <p style="color:#475569;font-size:13px;line-height:1.7;margin:0">
            Vous n'êtes pas à l'origine de cette demande ? Ignorez ce message : votre mot de passe
            actuel reste valable.
          </p>
        </div>

        <div style="background:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0">
          <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center">
            CASA CHAMS · Gestion locative · Guinée ·
            <a href="mailto:support@casachams.com" style="color:#0f766e">support@casachams.com</a>
          </p>
        </div>
      </div>
    </body>
    </html>
  `
}
