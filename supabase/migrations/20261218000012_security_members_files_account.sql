-- Correções da auditoria de segurança (segunda parte): membros, anexos, exclusão de conta e
-- funções internas.

-- 1. Entrar numa viagem só por convite -------------------------------------------
-- Antes o dono podia incluir qualquer usuário direto na tabela. Agora as linhas nascem apenas
-- das funções de convite e do gatilho que cria o dono; o dono muda o papel ou remove.
DROP POLICY IF EXISTS "members manage" ON public.trip_members;
DROP POLICY IF EXISTS "members owner update" ON public.trip_members;
DROP POLICY IF EXISTS "members owner delete" ON public.trip_members;
CREATE POLICY "members owner update" ON public.trip_members FOR UPDATE TO authenticated
  USING (public.is_trip_owner(trip_id, auth.uid()) AND role <> 'owner')
  WITH CHECK (public.is_trip_owner(trip_id, auth.uid()) AND role <> 'owner');
CREATE POLICY "members owner delete" ON public.trip_members FOR DELETE TO authenticated
  USING (public.is_trip_owner(trip_id, auth.uid()) AND role <> 'owner');
REVOKE INSERT, UPDATE ON public.trip_members FROM anon, authenticated;
GRANT UPDATE (role) ON public.trip_members TO authenticated;

-- 2. Anexos de viagem: media/{userId}/trips/{tripId}/{arquivo} ---------------------
-- Quem é membro lê (e gera links curtos); quem sai da viagem perde o acesso na hora.
CREATE OR REPLACE FUNCTION public.can_view_trip_file(_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE parts text[] := string_to_array(_name, '/');
BEGIN
  IF array_length(parts, 1) IS DISTINCT FROM 4 OR parts[2] <> 'trips'
     OR parts[3] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN public.can_view_trip(parts[3]::uuid, auth.uid());
END $$;
REVOKE EXECUTE ON FUNCTION public.can_view_trip_file(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_trip_file(text) TO authenticated;

DROP POLICY IF EXISTS "media read trip files" ON storage.objects;
CREATE POLICY "media read trip files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media' AND public.can_view_trip_file(name));

-- 3. Excluir conta exige o código do e-mail também no banco ------------------------
-- O token de acesso traz como e quando a pessoa entrou (claim "amr"); vale um código conferido
-- há no máximo 15 minutos.
CREATE OR REPLACE FUNCTION public.recently_verified_by_code()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(auth.jwt() -> 'amr') = 'array' THEN auth.jwt() -> 'amr' ELSE '[]'::jsonb END) m
    WHERE m ->> 'method' = 'otp'
      AND (m ->> 'timestamp')::numeric > extract(epoch FROM now()) - 900
  )
$$;
REVOKE EXECUTE ON FUNCTION public.recently_verified_by_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recently_verified_by_code() TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT public.recently_verified_by_code() THEN
    RAISE EXCEPTION 'reauthentication_required' USING ERRCODE = '42501';
  END IF;

  -- Viagens do usuário: apaga tudo delas por cascata (roteiro, gastos, convites, membros…)
  DELETE FROM public.trips WHERE owner_id = uid;
  -- Sai das viagens que outras pessoas compartilharam com ele
  DELETE FROM public.trip_members WHERE user_id = uid;
  UPDATE public.trip_invites SET accepted_by = NULL WHERE accepted_by = uid;
  -- Conta: perfil e carimbos manuais caem por cascata
  DELETE FROM auth.users WHERE id = uid;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- 4. Funções internas de acesso: fechadas para quem não está logado ----------------
REVOKE EXECUTE ON FUNCTION public.trip_role_of(uuid, uuid), public.can_view_trip(uuid, uuid),
  public.can_edit_trip(uuid, uuid), public.is_trip_owner(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trip_role_of(uuid, uuid), public.can_view_trip(uuid, uuid),
  public.can_edit_trip(uuid, uuid), public.is_trip_owner(uuid, uuid) TO authenticated, service_role;
