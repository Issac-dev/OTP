-- Allow a device to keep up to ten available offline authorization keys.
-- Calls remain limited to three keys because the client registers in batches.
CREATE OR REPLACE FUNCTION public.register_offline_secret_keys_v2(
  p_user_id uuid,
  p_device_id text,
  p_keys jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_available_count integer;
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

  -- Serialize refills for the same user/device so concurrent requests cannot
  -- exceed the ten-key limit.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':' || p_device_id, 0)
  );

  SELECT count(*)::integer
  INTO v_available_count
  FROM public.offline_secret_keys
  WHERE user_id = p_user_id
    AND device_id = p_device_id
    AND status = 'available';

  IF v_available_count + v_requested_count > 10 THEN
    RAISE EXCEPTION 'A device can have at most ten available offline keys.';
  END IF;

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

REVOKE ALL ON FUNCTION public.register_offline_secret_keys_v2(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_offline_secret_keys_v2(uuid, text, jsonb) TO service_role;
