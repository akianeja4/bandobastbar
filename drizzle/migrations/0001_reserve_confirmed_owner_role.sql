CREATE TABLE public.owner_reservations (email text PRIMARY KEY);
GRANT ALL ON public.owner_reservations TO service_role;
ALTER TABLE public.owner_reservations ENABLE ROW LEVEL SECURITY;
INSERT INTO public.owner_reservations(email) VALUES ('amitaneja78@gmail.com');
CREATE FUNCTION public.confirm_owner_role() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.email_confirmed_at IS NOT NULL AND EXISTS(SELECT 1 FROM public.owner_reservations WHERE email=lower(NEW.email)) THEN INSERT INTO public.user_roles(user_id,role) VALUES(NEW.id,'manager') ON CONFLICT(user_id,role) DO NOTHING; END IF; RETURN NEW; END $$;
REVOKE EXECUTE ON FUNCTION public.confirm_owner_role() FROM public,anon,authenticated;
CREATE TRIGGER confirmed_owner AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users FOR EACH ROW EXECUTE FUNCTION public.confirm_owner_role();