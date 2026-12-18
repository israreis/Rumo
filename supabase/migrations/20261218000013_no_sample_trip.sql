-- Usuários novos não ganham mais a viagem de exemplo (Lisboa e Porto): só o perfil é criado.
-- Viagens de exemplo já criadas continuam nas contas; cada um pode apagá-las pelo app.

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nm text;
BEGIN
  nm := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1));
  INSERT INTO public.profiles(id, full_name, avatar_url) VALUES (NEW.id, nm, NEW.raw_user_meta_data->>'avatar_url') ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS public.seed_sample_plan(uuid, date);
DROP FUNCTION IF EXISTS public.seed_sample_budget(uuid, date);
