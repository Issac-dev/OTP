
import { randomUUID } from 'node:crypto';
import { supabase } from '../config/supabase.js';

const PAYSTACK_URL = 'https://api.paystack.co';

function getTestKey() {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key?.startsWith('sk_live_')) {
    throw new Error('Live Paystack requires an sk_live_ PAYSTACK_SECRET_KEY.');
  }
  return key;
}

async function paystackRequest(endpoint, body) {
  const response = await fetch(`${PAYSTACK_URL}${endpoint}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${getTestKey()}`,
      'Content-Type': 'application/json'
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000)
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    throw new Error(result?.message || `Paystack request failed (${response.status}).`);
  }

  return result.data;
}

export async function createGuestPaymentRequest(
  userId,
  amountKobo,
  description = ''
) {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < 100 ||
    amountKobo > 5000000
  ) {
    throw new Error('Invalid payment amount.');
  }

  const { data, error } = await supabase
    .from('test_guest_payment_requests')
    .insert({
      recipient_user_id: userId,
      amount_kobo: amountKobo,
      description: String(description).slice(0, 120)
    })
    .select('id, amount_kobo, description, expires_at')
    .single();

  if (error) throw error;

  return data;
}

export async function initializeGuestCheckout(requestId, guestEmail, appUrl) {
  const { data: request, error } = await supabase
    .from('test_guest_payment_requests')
    .select('*')
    .eq('id', requestId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .single();

  if (error || !request) {
    throw new Error('Payment request is invalid or expired.');
  }

  const reference = `offlinepay_guest_test_${randomUUID()}`;

  const payment = await paystackRequest('/transaction/initialize', {
    email: guestEmail,
    amount: request.amount_kobo,
    currency: 'NGN',
    reference,
    callback_url: `${appUrl}/guest/receive/${request.id}`,
    metadata: {
      environment: 'offlinepay_test',
      payment_type: 'guest_receive',
      request_id: request.id,
      recipient_user_id: request.recipient_user_id
    }
  });

  const { error: updateError } = await supabase
    .from('test_guest_payment_requests')
    .update({ reference })
    .eq('id', request.id)
    .eq('status', 'pending');

  if (updateError) throw updateError;

  return {
    authorizationUrl: payment.authorization_url,
    reference
  };
}

export async function verifyGuestCheckout(reference) {
  if (!reference?.startsWith('offlinepay_guest_test_')) {
    throw new Error('Invalid guest payment reference.');
  }

  const payment = await paystackRequest(
    `/transaction/verify/${encodeURIComponent(reference)}`
  );

  if (
    payment.status !== 'success' ||
    payment.currency !== 'NGN' ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount < 100 ||
    payment.amount > 5000000 ||
    payment.metadata?.environment !== 'offlinepay_test' ||
    payment.metadata?.payment_type !== 'guest_receive'
  ) {
    throw new Error('Guest test payment could not be verified.');
  }

  const requestId = payment.metadata.request_id;
  const recipientUserId = payment.metadata.recipient_user_id;

  const { data: request, error } = await supabase
    .from('test_guest_payment_requests')
    .select('*')
    .eq('id', requestId)
    .eq('reference', reference)
    .eq('recipient_user_id', recipientUserId)
    .single();

  if (error || !request) {
    throw new Error('Payment request does not match.');
  }

  if (
    request.amount_kobo !== payment.amount ||
    request.status === 'expired'
  ) {
    throw new Error('Payment amount or request status does not match.');
  }

  const { data: credit, error: creditError } = await supabase.rpc(
    'credit_test_guest_payment',
    {
      p_recipient_user_id: recipientUserId,
      p_reference: reference,
      p_amount_kobo: payment.amount
    }
  );

  if (creditError) throw creditError;

  const { error: updateError } = await supabase
    .from('test_guest_payment_requests')
    .update({ status: 'verified' })
    .eq('id', requestId);

  if (updateError) throw updateError;

  return {
    success: true,
    duplicate: credit?.duplicate === true,
    reference,
    amountKobo: payment.amount
  };
}
