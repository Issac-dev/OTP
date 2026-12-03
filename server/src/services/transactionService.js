
import { webcrypto } from 'node:crypto';
import { supabase } from '../config/supabase.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validatePayload(payload, signature) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid payment payload.');
  }

  if (payload.version !== 1) {
    throw new Error('Unsupported payment version.');
  }

  if (!UUID_REGEX.test(payload.transactionId || '')) {
    throw new Error('Invalid transaction ID.');
  }

  if (!UUID_REGEX.test(payload.senderDeviceId || '')) {
    throw new Error('Invalid sender device ID.');
  }

  if (!UUID_REGEX.test(payload.reservationId || '')) {
    throw new Error('Invalid reservation ID.');
  }

  if (!Number.isSafeInteger(payload.amountKobo) || payload.amountKobo <= 0) {
    throw new Error('Invalid payment amount.');
  }

  if (!Number.isSafeInteger(payload.deviceCounter) || payload.deviceCounter <= 0) {
    throw new Error('Invalid device counter.');
  }

  if (payload.currency !== 'NGN') {
    throw new Error('Unsupported payment currency.');
  }

  if (!['internal_transfer', 'external_payout'].includes(payload.paymentType)) {
    throw new Error('Invalid payment type.');
  }

  if (payload.paymentType === 'internal_transfer') {
    if (!UUID_REGEX.test(payload.recipientWalletId || '')) {
      throw new Error('Invalid recipient wallet ID.');
    }
  }

  if (payload.paymentType === 'external_payout') {
    if (!payload.bankName?.trim()) {
      throw new Error('Bank name is required.');
    }

    if (!/^\d{10}$/.test(payload.accountNumber || '')) {
      throw new Error('Invalid bank account number.');
    }
  }

  if (
    typeof payload.reservationExpiresAt !== 'string' ||
    !Number.isFinite(Date.parse(payload.reservationExpiresAt))
  ) {
    throw new Error('Invalid reservation expiry.');
  }

  if (
    typeof signature !== 'string' ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)
  ) {
    throw new Error('Invalid payment signature format.');
  }
}

export async function syncOfflineTransaction(userId, payload, signature) {
  validatePayload(payload, signature);

  const { data: device, error: deviceError } = await supabase
    .from('devices')
    .select('id, public_key')
    .eq('id', payload.senderDeviceId)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .single();

  if (deviceError || !device) {
    throw new Error('Registered device not found or revoked.');
  }

  let publicKeyJwk;

  try {
    publicKeyJwk =
      typeof device.public_key === 'string'
        ? JSON.parse(device.public_key)
        : device.public_key;

    if (
      publicKeyJwk?.kty !== 'EC' ||
      publicKeyJwk?.crv !== 'P-256'
    ) {
      throw new Error('Invalid public key type.');
    }
  } catch {
    throw new Error('Stored device public key is invalid.');
  }

  let isValid;

  try {
    const publicKey = await webcrypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );

    const signatureBytes = Buffer.from(signature, 'base64');

    if (signatureBytes.length !== 64) {
      throw new Error('Invalid signature length.');
    }

    isValid = await webcrypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      signatureBytes,
      new TextEncoder().encode(JSON.stringify(payload))
    );
  } catch {
    throw new Error('Could not verify payment signature.');
  }

  if (!isValid) {
    throw new Error('Invalid payment signature.');
  }

  // Database RPC remains responsible for atomic duplicate,
  // reservation and transaction checks.
  const { data, error } = await supabase.rpc(
    'sync_offline_transaction',
    {
      p_user_id: userId,
      p_payload: payload,
      p_signature: signature
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function cancelOfflineTransaction(userId, transactionId) {
  if (!UUID_REGEX.test(transactionId || '')) {
    throw new Error('Invalid transaction ID.');
  }

  const { data, error } = await supabase.rpc(
    'cancel_wallet_transaction',
    {
      p_user_id: userId,
      p_transaction_id: transactionId
    }
  );

  if (error) throw new Error(error.message);

  return data;
}

export async function settleInternalTransfer(transactionId) {
  if (!UUID_REGEX.test(transactionId || '')) {
    throw new Error('Invalid transaction ID.');
  }

  const { data, error } = await supabase.rpc(
    'settle_internal_transfer',
    {
      p_transaction_id: transactionId
    }
  );

  if (error) throw new Error(error.message);

  return data;
}
