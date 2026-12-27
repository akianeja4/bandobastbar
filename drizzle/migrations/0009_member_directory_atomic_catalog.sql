CREATE TABLE public.pos_members (
 id text PRIMARY KEY,
 member_number text NOT NULL,
 full_name text NOT NULL,
 discount_kind text NOT NULL DEFAULT 'percentage',
 discount_value numeric NOT NULL DEFAULT 0,
 rate_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pos_members_number_key ON public.pos_members (lower(member_number));
CREATE INDEX pos_members_name_idx ON public.pos_members (lower(full_name), id);
GRANT SELECT ON public.pos_members TO authenticated;
GRANT ALL ON public.pos_members TO service_role;
ALTER TABLE public.pos_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY members_staff_read ON public.pos_members FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.pos_staff_roles WHERE user_id = (select auth.uid()) AND enabled));
CREATE FUNCTION public.pos_preserve_members() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
 IF NOT (NEW.catalog ? 'members') THEN NEW.catalog := jsonb_set(NEW.catalog, '{members}', coalesce(OLD.catalog->'members','[]'::jsonb)); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pos_preserve_members BEFORE UPDATE OF catalog ON public.pos_state FOR EACH ROW EXECUTE FUNCTION public.pos_preserve_members();
CREATE FUNCTION public.pos_sync_members() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
 IF coalesce(NEW.catalog->'members','[]'::jsonb) IS NOT DISTINCT FROM coalesce(OLD.catalog->'members','[]'::jsonb) THEN RETURN NEW; END IF;
 INSERT INTO public.pos_members(id,member_number,full_name,discount_kind,discount_value,rate_rules)
 SELECT m->>'id',m->>'number',m->>'name',m->>'kind',(m->>'value')::numeric,coalesce(m->'rates','[]'::jsonb) FROM jsonb_array_elements(NEW.catalog->'members') m
 ON CONFLICT(id) DO UPDATE SET member_number=excluded.member_number,full_name=excluded.full_name,discount_kind=excluded.discount_kind,discount_value=excluded.discount_value,rate_rules=excluded.rate_rules,updated_at=now();
 DELETE FROM public.pos_members WHERE id NOT IN (SELECT m->>'id' FROM jsonb_array_elements(NEW.catalog->'members') m);
 RETURN NEW;
END $$;
CREATE TRIGGER pos_sync_members AFTER UPDATE OF catalog ON public.pos_state FOR EACH ROW EXECUTE FUNCTION public.pos_sync_members();
REVOKE EXECUTE ON FUNCTION public.pos_preserve_members(), public.pos_sync_members() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_preserve_members(), public.pos_sync_members() TO service_role;
COMMENT ON TABLE public.pos_members IS 'Membership directory, synchronized atomically from the authoritative POS catalog; staff lookup, Admin-only commands for edits.';