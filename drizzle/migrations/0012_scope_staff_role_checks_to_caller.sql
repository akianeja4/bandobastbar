CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role AND _user_id = auth.uid()) $$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO authenticated,service_role;
DO $$ DECLARE target uuid; expected public.app_role; caller uuid := '00000000-0000-4000-8000-000000000099'; BEGIN
 SELECT user_id, role INTO target, expected FROM public.user_roles LIMIT 1;
 IF target IS NOT NULL THEN
 IF caller = target THEN caller := '00000000-0000-4000-8000-000000000098'; END IF;
 PERFORM set_config('request.jwt.claim.sub',caller::text,true);
 IF public.has_role(target,expected) THEN RAISE EXCEPTION 'Cross-account role check must be denied'; END IF;
 PERFORM set_config('request.jwt.claim.sub',target::text,true);
 IF NOT public.has_role(target,expected) THEN RAISE EXCEPTION 'Own role check must still work'; END IF;
 END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);
 IF public.has_role(caller,'manager') THEN RAISE EXCEPTION 'Unauthenticated check must be denied'; END IF;
END $$;