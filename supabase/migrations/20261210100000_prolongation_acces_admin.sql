-- ============================================================================
--  Prolongation de l'accès par l'administrateur
--
--  Jusqu'ici, seul un paiement SASPay déplaçait acces_jusqu_au
--  (crediter_abonnement, appelée par le webhook). L'administrateur n'avait
--  aucun moyen d'offrir un délai à une agence expirée — geste commercial,
--  règlement reçu en espèces, client historique — sinon à la main, en SQL.
--
--  accorder_acces() le fait en une transaction et en garde la trace. Elle est
--  appelée UNIQUEMENT par /api/admin/users (POST), avec la clé de service,
--  après vérification du rôle administrateur. Comme crediter_abonnement, elle
--  est fermée à anon et authenticated : un client qui saurait appeler l'API
--  sans l'interface ne peut pas s'offrir un an.
--
--  L'accès appartient à l'AGENCE (abonnements.organisation_id), pas à une
--  personne : prolonger rend l'écriture au propriétaire ET à ses
--  collaborateurs, dans les limites de leurs droits par domaine.
--
--  a_deja_paye n'est pas touché : un accès offert n'est pas un paiement, et ce
--  champ décide du message commercial affiché au client.
-- ============================================================================

-- Journal des prolongations. Table à part, comme paiements_abonnement : l'une
-- dit l'état courant, l'autre répond à « qui a ouvert quoi, quand, pourquoi ».
CREATE TABLE IF NOT EXISTS public.prolongations_acces (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  -- NULL si l'agence n'avait pas encore de ligne d'abonnement.
  acces_avant      TIMESTAMPTZ,
  acces_apres      TIMESTAMPTZ NOT NULL,
  accorde_par      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  motif            TEXT,
  cree_le          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prolongations_acces_organisation_idx
  ON public.prolongations_acces (organisation_id, cree_le DESC);

-- Aucune policy : la RLS active sans policy ferme la table aux clients. Seule
-- la clé de service la lit — c'est un journal d'administration.
ALTER TABLE public.prolongations_acces ENABLE ROW LEVEL SECURITY;

-- Une durée OU une date, jamais les deux.
--
--  p_duree     part de MAX(maintenant, accès actuel), comme un paiement :
--              offrir un mois à une agence encore active prolonge son accès,
--              ne le raccourcit pas.
--  p_jusqu_au  fixe l'échéance telle quelle — y compris plus tôt que
--              l'actuelle, pour corriger une erreur. Toujours dans le futur.
CREATE OR REPLACE FUNCTION public.accorder_acces(
  p_organisation UUID,
  p_admin        UUID,
  p_duree        INTERVAL    DEFAULT NULL,
  p_jusqu_au     TIMESTAMPTZ DEFAULT NULL,
  p_motif        TEXT        DEFAULT NULL
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_avant TIMESTAMPTZ;
  v_apres TIMESTAMPTZ;
BEGIN
  IF (p_duree IS NULL) = (p_jusqu_au IS NULL) THEN
    RAISE EXCEPTION 'accorder_acces : indiquer une durée ou une date, et une seule';
  END IF;

  -- Seconde barrière : la route vérifie déjà le rôle, mais la fonction ne se
  -- fie pas à l'identité que lui annonce son appelant.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_admin AND role = 'admin') THEN
    RAISE EXCEPTION 'accorder_acces : réservé à l''administrateur';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.organisations WHERE id = p_organisation) THEN
    RAISE EXCEPTION 'accorder_acces : agence introuvable';
  END IF;

  -- FOR UPDATE : deux prolongations simultanées s'additionnent au lieu de
  -- partir toutes deux de la même échéance.
  SELECT acces_jusqu_au INTO v_avant
    FROM public.abonnements
   WHERE organisation_id = p_organisation
     FOR UPDATE;

  v_apres := COALESCE(p_jusqu_au, GREATEST(now(), COALESCE(v_avant, now())) + p_duree);

  IF v_apres <= now() THEN
    RAISE EXCEPTION 'accorder_acces : la nouvelle échéance doit être dans le futur';
  END IF;

  INSERT INTO public.abonnements (organisation_id, acces_jusqu_au)
  VALUES (p_organisation, v_apres)
  ON CONFLICT (organisation_id) DO UPDATE SET acces_jusqu_au = EXCLUDED.acces_jusqu_au;

  INSERT INTO public.prolongations_acces (organisation_id, acces_avant, acces_apres, accorde_par, motif)
  VALUES (p_organisation, v_avant, v_apres, p_admin, NULLIF(TRIM(p_motif), ''));

  RETURN v_apres;
END;
$$;

-- Les privilèges par défaut posés le 11/10/2026 ouvrent toute nouvelle
-- fonction à authenticated : on la referme explicitement.
REVOKE EXECUTE ON FUNCTION public.accorder_acces(UUID, UUID, INTERVAL, TIMESTAMPTZ, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accorder_acces(UUID, UUID, INTERVAL, TIMESTAMPTZ, TEXT)
  TO service_role;
