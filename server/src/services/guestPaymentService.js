import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { supabase } from '../config/supabase.js';

import {
  initializeTestPayment,
  verifyTestPayment
} from './paystackService.js';

export async function issueGuestClaimToken(transactionId, userId) {
  const token = randomBytes(32).toString('hex');

  const tokenHash = createHash('sha256')
    .update(token)
    .digest('hex');

  const { data, error } = await supabase.rpc(
    'issue_guest_claim_token',
    {
      p_transaction_id: transactionId,
      p_user_id: userId,
      p_token_hash: tokenHash
    }
  );

  if (error) throw new Error(error.message);
  if (!data?.success) {
    throw new Error('Could not issue guest payment token.');
  }

  return {
    token,
    expiresAt: data.expires_at
  };
}

async function validateGuestTransfer(transactionId, token) {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw new Error('Invalid claim token.');
  }

  const tokenHash = createHash('sha256')
    .update(token)
    .digest('hex');

  const { data: transaction, error } = await supabase
    .from('transactions')
    .select(`
      id,
      sender_wallet_id,
      amount_kobo,
      currency,
      transaction_type,
      status,
      claim_token_hash,
      claim_token_expires_at
    `)
    .eq('id', transactionId)
    .single();

  if (error || !transaction) {
    throw new Error('Transfer not found.');
  }

  if (transaction.transaction_type !== 'external_payout') {
    throw new Error('This QR is not an external payout instruction.');
  }

  if (transaction.status !== 'pending_reconciliation') {
    throw new Error('This transfer is not available for checkout.');
  }

  if (
    !transaction.claim_token_hash ||
    !transaction.claim_token_expires_at
  ) {
    throw new Error('Guest payment token has not been issued.');
  }

  if (new Date(transaction.claim_token_expires_at) <= new Date()) {
    throw new Error('Guest payment token has expired.');
  }

  const storedHash = String(transaction.claim_token_hash).toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(storedHash)) {
    throw new Error('Stored guest token is invalid.');
  }

  const supplied = Buffer.from(tokenHash, 'hex');
  const stored = Buffer.from(storedHash, 'hex');

  if (!timingSafeEqual(supplied, stored)) {
    throw new Error('Invalid guest payment token.');
  }

  const { data: wallet, error: walletError } = await supabase
    .from('wallets')
    .select('user_id')
    .eq('id', transaction.sender_wallet_id)
    .single();

  if (walletError || !wallet?.user_id) {
    throw new Error('Transfer owner could not be verified.');
  }

  return {
    transaction,
    userId: wallet.user_id
  };
}

export async function initializeGuestTestCheckout(
  transactionId,
  token,
  email
) {
  const { transaction, userId } = await validateGuestTransfer(
    transactionId,
    token
  );

  if (transaction.currency !== 'NGN') {
    throw new Error('Only NGN test checkouts are supported.');
  }

  const reference =
    `offlinepay_test_${randomBytes(16).toString('hex')}`;

  const callbackUrl =
    `${process.env.CLIENT_URL}/pay/${transactionId}`;

  const checkout = await initializeTestPayment({
    email,
    userId,
    amountKobo: Number(transaction.amount_kobo),
    reference,
    callbackUrl,
    metadata: {
      transaction_id: transactionId,
      payment_type: 'external_payout_test'
    }
  });

  return {
    reference,
    authorizationUrl: checkout.authorization_url
  };
}

export async function verifyGuestTestCheckout(reference, transactionId) {
  const payment = await verifyTestPayment(reference);

  if (
    payment.status !== 'success' ||
    payment.currency !== 'NGN' ||
    payment.metadata?.environment !== 'offlinepay_test' ||
    payment.metadata?.payment_type !== 'external_payout_test' ||
    payment.metadata?.transaction_id !== transactionId
  ) {
    throw new Error('Paystack test payment could not be verified.');
  }

  return {
    reference: payment.reference,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status
  };
}

// Retained for compatibility with any existing code that imports it.
// This old function only claims the instruction; it does not settle a payout.
export async function claimGuestExternalPayout(transactionId, token) {
  const tokenHash = createHash('sha256')
    .update(token)
    .digest('hex');

  const { data, error } = await supabase.rpc(
    'claim_guest_external_payout',
    {
      p_transaction_id: transactionId,
      p_token_hash: tokenHash
    }
  );

  if (error) throw new Error(error.message);
  if (!data?.success) {
    throw new Error('Payment instruction could not be processed.');
  }

  return data;
}