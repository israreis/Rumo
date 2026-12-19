-- Últimas correções da auditoria de segurança: convite só vale com o aceite da pessoa, e anexos
-- têm tamanho máximo.

-- 1. Convites -------------------------------------------------------------------
-- Antes, abrir o app aceitava todos os convites: qualquer conta podia incluir alguém numa viagem
-- e ler o nome e a foto da pessoa. Agora o app lista os convites e ela aceita ou recusa.
DROP FUNCTION IF EXISTS public.accept_pending_invites();

-- Quem convida é o dono da viagem; trip_invites.invited_by não serve, pois o cliente pode gravá-lo.
CREATE OR REPLACE FUNCTION public.get_pending_invites()
RETURNS TABLE (token uuid, role public.trip_role, trip_name text, start_date date, end_date date, owner_name text, owner_email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.token, i.role, t.name, t.start_date, t.end_date, p.full_name, u.email::text
  FROM public.trip_invites i
  JOIN public.trips t ON t.id = i.trip_id
  LEFT JOIN public.profiles p ON p.id = t.owner_id
  LEFT JOIN auth.users u ON u.id = t.owner_id
  WHERE i.email = lower(auth.jwt() ->> 'email') AND i.accepted_at IS NULL
  ORDER BY i.created_at
$$;

CREATE OR REPLACE FUNCTION public.decline_trip_invite(_token uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.trip_invites
  WHERE token = _token AND email = lower(auth.jwt() ->> 'email') AND accepted_at IS NULL
$$;

REVOKE EXECUTE ON FUNCTION public.get_pending_invites() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.decline_trip_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_trip_invite(uuid) TO authenticated;

-- 2. Arquivos: no máximo 20 MB cada ------------------------------------------------
-- O app baixa os anexos da viagem para uso offline no aparelho de todos os membros.
UPDATE storage.buckets SET file_size_limit = 20 * 1024 * 1024 WHERE id = 'media';
