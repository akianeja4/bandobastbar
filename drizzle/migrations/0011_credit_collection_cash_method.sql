CREATE OR REPLACE FUNCTION public.pos_collect_due(_id text, _user_id uuid, _name text, _role text, _method text)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $function$
DECLARE p jsonb;
BEGIN
  IF _method IS NULL OR _method NOT IN ('Cash','UPI') THEN RAISE EXCEPTION 'Choose Cash or UPI for credit collection'; END IF;
  IF _role IS NULL OR _role NOT IN ('admin','manager','cashier') THEN RAISE EXCEPTION 'Cashier access required'; END IF;
  SELECT payload INTO p FROM public.pos_sales WHERE id=_id FOR UPDATE;
  IF p IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'payments') x WHERE x->>'method'='Credit' AND (x->>'amount')::numeric > 0) THEN
    RAISE EXCEPTION 'No outstanding credit found';
  END IF;
  UPDATE public.pos_sales SET payload=jsonb_set(p,'{payments}',(SELECT jsonb_agg(CASE WHEN x->>'method'='Credit' THEN jsonb_set(x,'{method}',to_jsonb(_method)) ELSE x END ORDER BY n) FROM jsonb_array_elements(p->'payments') WITH ORDINALITY AS entries(x,n))) WHERE id=_id;
  INSERT INTO public.pos_audit_logs(user_id,user_name,role,action) VALUES(_user_id,_name,_role,'Collected credit via '||_method||': '||_id);
END $function$;
REVOKE ALL ON FUNCTION public.pos_collect_due(text,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pos_collect_due(text,uuid,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.pos_collect_due(_id text, _user_id uuid, _name text, _role text)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $function$
BEGIN PERFORM public.pos_collect_due(_id,_user_id,_name,_role,'UPI'); END $function$;
REVOKE ALL ON FUNCTION public.pos_collect_due(text,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pos_collect_due(text,uuid,text,text) TO service_role;