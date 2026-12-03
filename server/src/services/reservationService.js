
import { supabase } from '../config/supabase.js';

export async function createOfflineReservation(
  userId,
  deviceId,
  amountKobo,
  expiresAt
) {
  const { data, error } = await supabase.rpc(
    'create_offline_reservation',
    {
      p_user_id: userId,
      p_device_id: deviceId,
      p_amount_kobo: amountKobo,
      p_expires_at: expiresAt
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return data;
}
