-- Correções da auditoria de segurança: convites de uso único e proteção do dono da viagem.

-- 1. Dono e link público -------------------------------------------------------
-- A política "trips update" deixa editores alterarem a viagem; este gatilho limita as colunas
-- sensíveis. Vale só para quem chega pelo app (authenticated/anon): o painel do Supabase,
-- service_role e funções security definer continuam podendo corrigir dados.
CREATE OR REPLACE FUNCTION public.guard_trip_ownership()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'trip_owner_immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.public_token IS DISTINCT FROM OLD.public_token
     AND NOT public.is_trip_owner(OLD.id, auth.uid()) THEN
    RAISE EXCEPTION 'public_link_owner_only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trips_guard_ownership ON public.trips;
CREATE TRIGGER trips_guard_ownership BEFORE UPDATE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.guard_trip_ownership();

-- 2. Convite vale uma vez só ---------------------------------------------------
-- Reabrir o link continua levando quem ainda é membro até a viagem, mas sem mexer no papel;
-- quem foi removido precisa de um convite novo.
CREATE OR REPLACE FUNCTION public.accept_trip_invite(_token uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv public.trip_invites;
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO inv FROM public.trip_invites WHERE token = _token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite_not_found'; END IF;
  IF inv.email <> me THEN RAISE EXCEPTION 'invite_email_mismatch'; END IF;
  IF inv.accepted_at IS NOT NULL THEN
    IF public.can_view_trip(inv.trip_id, auth.uid()) THEN RETURN inv.trip_id; END IF;
    RAISE EXCEPTION 'invite_already_used';
  END IF;
  INSERT INTO public.trip_members(trip_id, user_id, role) VALUES (inv.trip_id, auth.uid(), inv.role)
    ON CONFLICT (trip_id, user_id) DO UPDATE SET role = EXCLUDED.role
    WHERE public.trip_members.role <> 'owner';
  UPDATE public.trip_invites SET accepted_at = now(), accepted_by = auth.uid() WHERE id = inv.id;
  RETURN inv.trip_id;
END $$;

-- 3. Ao sair ou ser removido, os convites da pessoa naquela viagem são apagados ---
-- (inclusive um convite pendente para o mesmo e-mail, que seria aceito ao abrir o app).
CREATE OR REPLACE FUNCTION public.drop_invites_of_removed_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.trip_invites i
  WHERE i.trip_id = OLD.trip_id
    AND (i.accepted_by = OLD.user_id
      OR i.email = (SELECT lower(u.email) FROM auth.users u WHERE u.id = OLD.user_id));
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trip_members_drop_invites ON public.trip_members;
CREATE TRIGGER trip_members_drop_invites AFTER DELETE ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.drop_invites_of_removed_member();

REVOKE EXECUTE ON FUNCTION public.guard_trip_ownership() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.drop_invites_of_removed_member() FROM PUBLIC, anon, authenticated;
