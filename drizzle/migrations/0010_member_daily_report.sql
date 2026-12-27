CREATE FUNCTION public.pos_member_daily_report(_from timestamptz, _to timestamptz) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.member_number),'[]'::jsonb) FROM (
 SELECT payload->'member'->>'number' AS member_number, payload->'member'->>'name' AS member_name, count(*) AS bills, sum(total) AS total, sum(coalesce((payload->>'memberDiscount')::numeric,0)) AS discount
 FROM public.pos_sales WHERE created_at >= _from AND created_at < _to AND payload->'member'->>'number' IS NOT NULL
 GROUP BY payload->'member'->>'number', payload->'member'->>'name'
 ) r;
$$;
REVOKE EXECUTE ON FUNCTION public.pos_member_daily_report(timestamptz,timestamptz) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pos_member_daily_report(timestamptz,timestamptz) TO service_role;