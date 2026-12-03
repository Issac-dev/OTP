
import { supabase } from '../config/supabase.js';

export async function registerDevice(userId, deviceName, publicKey) {
  const { data, error } = await supabase
    .from('devices')
    .insert({
      user_id: userId,
      device_name: deviceName,
      public_key: JSON.stringify(publicKey)
    })
    .select('id, device_name, created_at')
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function getUserDevices(userId) {
  const { data, error } = await supabase
    .from('devices')
    .select('id, device_name, created_at, revoked_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data;
}
export async function getDevicePublicKey(deviceId) {
  const { data, error } = await supabase
    .from('devices')
    .select('id, public_key')
    .eq('id', deviceId)
    .is('revoked_at', null)
    .single();

  if (error || !data) {
    throw new Error('Registered device not found or revoked.');
  }

  let publicKey;

  try {
    publicKey =
      typeof data.public_key === 'string'
        ? JSON.parse(data.public_key)
        : data.public_key;
  } catch {
    throw new Error('Device public key is invalid.');
  }

  return {
    deviceId: data.id,
    publicKey
  };
}