
import { supabase } from '../config/supabase.js';

export async function claimOfflinePayment(userId, transactionId) {
  const { data, error } = await supabase.rpc(
    'claim_offline_payment',
    {
      p_user_id: userId,
      p_transaction_id: transactionId
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return data;
}
