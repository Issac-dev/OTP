-- Reserve an offline payout's full wallet cost before asking Paystack to send it.
-- The principal and fee events are written atomically, so concurrent QR claims
-- cannot both spend the same wallet balance.
CREATE OR REPLACE FUNCTION public.reserve_wallet_transfer_debit(
  p_user_id uuid,
  p_reference text,
  p_amount_kobo bigint,
  p_fee_kobo bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet_id uuid;
  v_balance bigint;
  v_principal public.wallet_balance_events%ROWTYPE;
  v_fee public.wallet_balance_events%ROWTYPE;
  v_has_principal boolean;
  v_has_fee boolean := false;
  v_debit_now bigint := 0;
BEGIN
  IF p_user_id IS NULL
     OR p_reference IS NULL
     OR btrim(p_reference) = ''
     OR p_amount_kobo IS NULL
     OR p_amount_kobo <= 0
     OR p_fee_kobo IS NULL
     OR p_fee_kobo < 0 THEN
    RAISE EXCEPTION 'Invalid wallet transfer debit.';
  END IF;

  SELECT id, balance_kobo
  INTO v_wallet_id, v_balance
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Wallet not found.';
  END IF;

  SELECT * INTO v_principal
  FROM public.wallet_balance_events
  WHERE reference = p_reference;
  v_has_principal := FOUND;

  IF v_has_principal AND (
    v_principal.user_id <> p_user_id
    OR v_principal.amount_kobo <> p_amount_kobo
    OR v_principal.direction <> 'debit'
  ) THEN
    RAISE EXCEPTION 'Transfer reference conflicts with an existing wallet event.';
  END IF;

  SELECT * INTO v_fee
  FROM public.wallet_balance_events
  WHERE reference = p_reference || ':fees';
  v_has_fee := FOUND;

  IF v_has_fee AND (
    v_fee.user_id <> p_user_id
    OR v_fee.amount_kobo <> p_fee_kobo
    OR v_fee.direction <> 'debit'
  ) THEN
    RAISE EXCEPTION 'Transfer fee reference conflicts with an existing wallet event.';
  END IF;

  IF v_has_principal AND (v_has_fee OR p_fee_kobo = 0) THEN
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'balance_kobo', v_balance
    );
  END IF;

  IF NOT v_has_principal THEN
    v_debit_now := v_debit_now + p_amount_kobo;
  END IF;
  IF p_fee_kobo > 0 AND NOT v_has_fee THEN
    v_debit_now := v_debit_now + p_fee_kobo;
  END IF;

  IF v_balance < v_debit_now THEN
    RAISE EXCEPTION 'Insufficient available wallet balance.';
  END IF;

  IF NOT v_has_principal THEN
    INSERT INTO public.wallet_balance_events (reference, user_id, amount_kobo, direction)
    VALUES (p_reference, p_user_id, p_amount_kobo, 'debit');
  END IF;

  IF p_fee_kobo > 0 AND NOT v_has_fee THEN
    INSERT INTO public.wallet_balance_events (reference, user_id, amount_kobo, direction)
    VALUES (p_reference || ':fees', p_user_id, p_fee_kobo, 'debit');
  END IF;

  UPDATE public.wallets
  SET balance_kobo = balance_kobo - v_debit_now
  WHERE id = v_wallet_id
  RETURNING balance_kobo INTO v_balance;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'balance_kobo', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_wallet_transfer_debit(uuid, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_wallet_transfer_debit(uuid, text, bigint, bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.refund_wallet_transfer_debit(
  p_user_id uuid,
  p_reference text,
  p_amount_kobo bigint,
  p_fee_kobo bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet_id uuid;
  v_balance bigint;
  v_principal public.wallet_balance_events%ROWTYPE;
  v_fee public.wallet_balance_events%ROWTYPE;
  v_refund public.wallet_balance_events%ROWTYPE;
  v_has_principal boolean;
  v_has_fee boolean := false;
  v_refund_amount bigint := 0;
BEGIN
  IF p_user_id IS NULL
     OR p_reference IS NULL
     OR btrim(p_reference) = ''
     OR p_amount_kobo IS NULL
     OR p_amount_kobo <= 0
     OR p_fee_kobo IS NULL
     OR p_fee_kobo < 0 THEN
    RAISE EXCEPTION 'Invalid wallet transfer refund.';
  END IF;

  SELECT id, balance_kobo
  INTO v_wallet_id, v_balance
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Wallet not found.';
  END IF;

  SELECT * INTO v_principal
  FROM public.wallet_balance_events
  WHERE reference = p_reference;
  v_has_principal := FOUND;

  IF NOT v_has_principal THEN
    RETURN jsonb_build_object('success', true, 'refunded', false, 'balance_kobo', v_balance);
  END IF;

  IF v_principal.user_id <> p_user_id
     OR v_principal.amount_kobo <> p_amount_kobo
     OR v_principal.direction <> 'debit' THEN
    RAISE EXCEPTION 'Transfer debit does not match the refund request.';
  END IF;
  v_refund_amount := v_principal.amount_kobo;

  SELECT * INTO v_fee
  FROM public.wallet_balance_events
  WHERE reference = p_reference || ':fees';
  v_has_fee := FOUND;

  IF v_has_fee THEN
    IF v_fee.user_id <> p_user_id
       OR v_fee.amount_kobo <> p_fee_kobo
       OR v_fee.direction <> 'debit' THEN
      RAISE EXCEPTION 'Transfer fee debit does not match the refund request.';
    END IF;
    v_refund_amount := v_refund_amount + v_fee.amount_kobo;
  END IF;

  SELECT * INTO v_refund
  FROM public.wallet_balance_events
  WHERE reference = p_reference || ':refund';

  IF FOUND THEN
    IF v_refund.user_id <> p_user_id
       OR v_refund.amount_kobo <> v_refund_amount
       OR v_refund.direction <> 'credit' THEN
      RAISE EXCEPTION 'Transfer refund reference conflicts with an existing wallet event.';
    END IF;
    RETURN jsonb_build_object('success', true, 'refunded', true, 'duplicate', true, 'balance_kobo', v_balance);
  END IF;

  INSERT INTO public.wallet_balance_events (reference, user_id, amount_kobo, direction)
  VALUES (p_reference || ':refund', p_user_id, v_refund_amount, 'credit');

  UPDATE public.wallets
  SET balance_kobo = balance_kobo + v_refund_amount
  WHERE id = v_wallet_id
  RETURNING balance_kobo INTO v_balance;

  RETURN jsonb_build_object('success', true, 'refunded', true, 'duplicate', false, 'balance_kobo', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.refund_wallet_transfer_debit(uuid, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_wallet_transfer_debit(uuid, text, bigint, bigint) TO service_role;
