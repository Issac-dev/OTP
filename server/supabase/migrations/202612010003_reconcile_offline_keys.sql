-- Reconcile abandoned server-side keys with the key records still held by the
-- device, then register the next small batch. Locally reserved keys are kept
-- so already generated QR codes remain verifiable.
CREATE OR REPLACE FUNCTION public.register_offline_secret_keys_v3(
  p_user_id uuid,
  p_device_id text,
  p_keys jsonb,
  p_retained_key_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_count integer;
  v_registered jsonb;
BEGIN
  IF p_user_id IS NULL OR p_device_id IS NULL OR btrim(p_device_id) = '' THEN
    RAISE EXCEPTION 'User ID and device ID are required.';
  END IF;

  IF jsonb_typeof(p_keys) <> 'array' THEN
    RAISE EXCEPTION 'Keys must be provided as an array.';
  END IF;

  v_requested_count := jsonb_array_length(p_keys);
  IF v_requested_count < 1 OR v_requested_count > 3 THEN
    RAISE EXCEPTION 'Register between 1 and 3 public keys per request.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_keys) AS item
    WHERE jsonb_typeof(item) <> 'object'
       OR jsonb_typeof(item->'public_key_pem') <> 'string'
       OR length(item->>'public_key_pem') > 2000
       OR (item->>'public_key_pem') NOT LIKE '%-----BEGIN PUBLIC KEY-----%'
  ) THEN
    RAISE EXCEPTION 'One or more public keys are invalid.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':' || p_device_id, 0)
  );

  -- Remove server-side availability for keys no longer held by this device.
  -- A transfer already submitted has already changed its key status, so it is
  -- not touched here.
  DELETE FROM public.offline_secret_keys
  WHERE user_id = p_user_id
    AND device_id = p_device_id
    AND status = 'available'
    AND NOT (id = ANY(coalesce(p_retained_key_ids, ARRAY[]::uuid[])));

  WITH inserted AS (
    INSERT INTO public.offline_secret_keys (
      user_id,
      device_id,
      public_key_pem,
      status
    )
    SELECT
      p_user_id,
      p_device_id,
      item->>'public_key_pem',
      'available'
    FROM jsonb_array_elements(p_keys) AS item
    RETURNING id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id)), '[]'::jsonb)
  INTO v_registered
  FROM inserted;

  RETURN v_registered;
END;
$$;

REVOKE ALL ON FUNCTION public.register_offline_secret_keys_v3(uuid, text, jsonb, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_offline_secret_keys_v3(uuid, text, jsonb, uuid[]) TO service_role;
