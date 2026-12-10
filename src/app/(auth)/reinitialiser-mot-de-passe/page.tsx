import { FormulaireReinitialisation } from './formulaire'

/**
 * Arrivée depuis le lien du courriel « mot de passe oublié ».
 *
 * Le jeton est lu ici, côté serveur, et remis au formulaire : il n'est
 * vérifié — donc consommé — qu'à la validation du nouveau mot de passe.
 */
export default async function ReinitialiserMotDePassePage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string | string[] }>
}) {
  const { token_hash } = await searchParams
  return <FormulaireReinitialisation jeton={typeof token_hash === 'string' ? token_hash : null} />
}
