import { supabase } from '../config/supabase.js';
import { calculateTransferFees } from './transferFees.js';

export async function debitSuccessfulTransfer({
  userId,
  reference,
  amountKobo,
}) {
  const fees = calculateTransferFees(amountKobo);
  const { error } = await supabase.rpc('reserve_wallet_transfer_debit', {
    p_user_id: userId,
    p_reference: reference,
    p_amount_kobo: amountKobo,
    p_fee_kobo: fees.totalFeeKobo,
  });

  if (error) throw error;

  return fees;
}

export async function refundFailedTransfer({ userId, reference, amountKobo }) {
  const fees = calculateTransferFees(amountKobo);
  const { error } = await supabase.rpc('refund_wallet_transfer_debit', {
    p_user_id: userId,
    p_reference: reference,
    p_amount_kobo: amountKobo,
    p_fee_kobo: fees.totalFeeKobo,
  });

  if (error) throw error;
  return { ...fees, totalDebitKobo: amountKobo + fees.totalFeeKobo };
}
