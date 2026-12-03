
import {
  createHash,
  verify as verifySignature,
} from 'node:crypto';

import { supabase } from '../config/supabase.js';

// REGISTER PUBLIC KEYS
export async function registerOfflinePublicKeys(
  userId,
  deviceId,
  publicKeys,
  retainedKeyIds
) {
  if (!userId || !deviceId) {
    throw new Error('User ID and device ID are required.');
  }

  if (
    !Array.isArray(publicKeys) ||
    publicKeys.length < 1 ||
    publicKeys.length > 3
  ) {
    throw new Error('Register between 1 and 3 public keys per request.');
  }

  const keys = publicKeys.map((publicKeyPem) => {
    if (
      typeof publicKeyPem !== 'string' ||
      !publicKeyPem.includes('-----BEGIN PUBLIC KEY-----')
    ) {
      throw new Error('Invalid public key format.');
    }

    return { public_key_pem: publicKeyPem };
  });

  const { data, error } = await supabase.rpc(
    'register_offline_secret_keys_v3',
    {
      p_user_id: userId,
      p_device_id: deviceId,
      p_keys: keys,
      p_retained_key_ids: retainedKeyIds,
    }
  );

  if (error) {
    console.error('Key registration RPC error:', error);
    throw new Error(error.message);
  }

  return Array.isArray(data) ? data : [];
}

// VERIFY OFFLINE TRANSFER SIGNATURE
export async function verifyOfflinePayload({
  keyId,
  deviceId,
  payloadString,
  signature,
}) {
  if (!keyId || !deviceId || !payloadString || !signature) {
    throw new Error('Missing signature verification information.');
  }

  if (
    typeof signature !== 'string' ||
    !/^[a-f0-9]{128}$/i.test(signature)
  ) {
    throw new Error('Invalid digital signature format.');
  }

  const { data: key, error } = await supabase
    .from('offline_secret_keys')
    .select('id, user_id, device_id, public_key_pem, status')
    .eq('id', keyId)
    .eq('device_id', deviceId)
    .maybeSingle();

  if (error) {
    console.error('Key lookup error:', error);
    throw new Error('Could not retrieve authorization key.');
  }

  if (!key || key.status !== 'available') {
    throw new Error('Authorization key is invalid or already used.');
  }

  const isValid = verifySignature(
    null,
    Buffer.from(payloadString, 'utf8'),
    key.public_key_pem,
    Buffer.from(signature, 'hex')
  );

  if (!isValid) {
    throw new Error('Transfer signature verification failed.');
  }

  const payloadHash = createHash('sha256')
    .update(payloadString, 'utf8')
    .digest('hex');

  return {
    senderUserId: key.user_id,
    payloadHash,
  };
}
