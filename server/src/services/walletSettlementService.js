import { supabase } from '../config/supabase.js';
import { calculateTransferFees } from './transferFees.js';

export async function debitSuccessfulTransfer({
  userId,
  reference,
  amountKobo,
}) {
  const fees = calculateTransferFees(amountKobo);
  const { error: principalError } = await supabase.rpc('apply_wallet_balance_change', {
    p_user_id: userId,
    p_reference: reference,
    p_amount_kobo: amountKobo,
    p_direction: 'debit',
  });

  if (principalError) throw principalError;

  if (fees.totalFeeKobo > 0) {
    const { error: feeError } = await supabase.rpc('apply_wallet_balance_change', {
      p_user_id: userId,
      p_reference: `${reference}:fees`,
      p_amount_kobo: fees.totalFeeKobo,
      p_direction: 'debit',
    });

    if (feeError) throw feeError;
  }

  return fees;
}
