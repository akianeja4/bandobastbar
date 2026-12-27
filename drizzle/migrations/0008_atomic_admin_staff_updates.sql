CREATE OR REPLACE FUNCTION public.pos_change_staff(_actor uuid, _actor_name text, _target uuid, _role text, _pin_hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE old_role text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pos_staff_roles r
    JOIN auth.users u ON u.id = r.user_id
    JOIN public.owner_reservations o ON o.email = lower(u.email)
    WHERE r.user_id = _actor AND r.role = 'admin' AND r.enabled
      AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Designated Admin access required.'; END IF;
  IF _role IS NULL OR _role NOT IN ('pending','cashier','captain','manager','admin') THEN
    RAISE EXCEPTION 'Choose a valid staff role.';
  END IF;
  PERFORM p.id FROM public.profiles p WHERE p.id = _target FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = _target AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Staff must create and confirm their account first.'; END IF;
  IF _actor = _target AND _role <> 'admin' THEN
    RAISE EXCEPTION 'You cannot revoke your own Admin access.';
  END IF;
  IF _role = 'admin' AND NOT EXISTS (
    SELECT 1 FROM auth.users u JOIN public.owner_reservations o ON o.email = lower(u.email)
    WHERE u.id = _target
  ) THEN RAISE EXCEPTION 'Only designated Admin emails can receive Admin access.'; END IF;
  SELECT r.role INTO old_role FROM public.pos_staff_roles r WHERE r.user_id = _target;
  IF _role = 'pending' THEN
    DELETE FROM public.pos_staff_roles r WHERE r.user_id = _target;
  ELSE
    INSERT INTO public.pos_staff_roles(user_id,role,enabled) VALUES(_target,_role,true)
    ON CONFLICT(user_id) DO UPDATE SET role = EXCLUDED.role, enabled = true;
  END IF;
  IF _pin_hash IS NOT NULL THEN
    INSERT INTO public.counter_credentials(user_id,pin_hash) VALUES(_target,_pin_hash)
    ON CONFLICT(user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash,
      session_version = counter_credentials.session_version + 1;
    DELETE FROM public.counter_attempts c WHERE c.key IN ('pin:' || _target,'pin-day:' || _target);
  END IF;
  UPDATE public.pos_device_leases l SET revoked = true WHERE l.user_id = _target AND NOT l.revoked;
  INSERT INTO public.pos_audit_logs(user_id,user_name,role,action)
  VALUES(_actor,_actor_name,'admin','Updated staff access: ' || _target::text || ' · ' ||
    COALESCE(old_role,'pending') || ' → ' || _role ||
    CASE WHEN _pin_hash IS NOT NULL THEN ' · Reset Counter PIN' ELSE '' END);
END
$function$;
REVOKE ALL ON FUNCTION public.pos_change_staff(uuid,text,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_change_staff(uuid,text,uuid,text,text) TO service_role;