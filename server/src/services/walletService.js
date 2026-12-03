
import { supabase } from '../config/supabase.js';

export async function getUserWallet(userId) {
  const { data, error } = await supabase
    .from('wallets')
    .select(`
      id,
      user_id,
      balance_kobo,
      currency,
      created_at
    `)
    .eq('user_id', userId)
    .single();

  if (error) {
    throw error;
  }

  return data;
}
