/**
 * Adresse publique de l'environnement, pour les liens des courriels.
 *
 * Volontairement SANS le préfixe NEXT_PUBLIC_, et il ne faut pas le rétablir
 * « par cohérence » : Next remplace les NEXT_PUBLIC_* par leur valeur au moment
 * de la construction. Préfixée, cette adresse serait figée dans l'image Docker,
 * et l'image validée en recette enverrait des liens vers dev.casachams.com une
 * fois promue en production. Sans préfixe, elle est lue au démarrage, ce qui
 * permet à une même image de servir les deux environnements.
 *
 * Jamais déduite de la requête (en-tête Host) : un lien de réinitialisation
 * bâti sur l'en-tête Host enverrait le jeton de la victime au domaine choisi
 * par l'attaquant qui a fait la demande.
 *
 * Ce code ne tourne que côté serveur : le navigateur n'a jamais besoin de la lire.
 */
export function adresseApplication(): string {
  return process.env.APP_URL || 'https://casachams.com'
}
