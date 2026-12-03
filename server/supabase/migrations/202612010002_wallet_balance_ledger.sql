-- Idempotent balance updates for verified Paystack wallet funding and payouts.
CREATE TABLE IF NOT EXISTS public.wallet_balance_events (
  reference text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_balance_events_user_created_idx
  ON public.wallet_balance_events (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.apply_wallet_balance_change(
  p_user_id uuid,
  p_reference text,
  p_amount_kobo bigint,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance bigint;
  v_wallet_id uuid;
  v_existing public.wallet_balance_events%ROWTYPE;
BEGIN
  IF p_user_id IS NULL
     OR p_reference IS NULL
     OR btrim(p_reference) = ''
     OR p_amount_kobo IS NULL
     OR p_amount_kobo <= 0
     OR p_direction IS NULL
     OR p_direction NOT IN ('credit', 'debit') THEN
    RAISE EXCEPTION 'Invalid wallet balance change.';
  END IF;

  SELECT id, balance_kobo
  INTO v_wallet_id, v_balance
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Wallet not found.';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.wallet_balance_events
  WHERE reference = p_reference;

  IF FOUND THEN
    IF v_existing.user_id <> p_user_id
       OR v_existing.amount_kobo <> p_amount_kobo
       OR v_existing.direction <> p_direction THEN
      RAISE EXCEPTION 'Reference was already applied to a different wallet change.';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'balance_kobo', v_balance
    );
  END IF;

  IF p_direction = 'debit' AND v_balance < p_amount_kobo THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  INSERT INTO public.wallet_balance_events (
    reference,
    user_id,
    amount_kobo,
    direction
  ) VALUES (
    p_reference,
    p_user_id,
    p_amount_kobo,
    p_direction
  );

  UPDATE public.wallets
  SET balance_kobo = balance_kobo +
      CASE WHEN p_direction = 'credit' THEN p_amount_kobo ELSE -p_amount_kobo END
  WHERE id = v_wallet_id
  RETURNING balance_kobo INTO v_balance;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'balance_kobo', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_wallet_balance_change(uuid, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_wallet_balance_change(uuid, text, bigint, text) TO service_role;
