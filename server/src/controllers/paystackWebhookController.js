import { createHmac, timingSafeEqual } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import {
  debitSuccessfulTransfer,
  refundFailedTransfer,
} from '../services/walletSettlementService.js';

function hasValidSignature(req) {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  const supplied = req.headers['x-paystack-signature'];

  if (!secret || typeof supplied !== 'string' || !Buffer.isBuffer(req.rawBody)) {
    return false;
  }

  const expected = createHmac('sha512', secret)
    .update(req.rawBody)
    .digest('hex');
  const suppliedBuffer = Buffer.from(supplied, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');

  return suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer);
}

export async function handlePaystackWebhook(req, res) {
  if (!hasValidSignature(req)) {
    return res.status(401).json({ success: false });
  }

  const event = req.body;
  const payment = event?.data;

  try {
    if (
      process.env.PAYSTACK_SECRET_KEY?.trim().startsWith('sk_live_') &&
      event?.event === 'charge.success' &&
      typeof payment?.reference === 'string' &&
      payment.reference.startsWith('offlinepay_test_') &&
      payment.currency === 'NGN' &&
      payment.metadata?.environment === 'offlinepay_test' &&
      typeof payment.metadata?.user_id === 'string' &&
      Number.isSafeInteger(payment.amount) &&
      payment.amount > 0
    ) {
      const { error } = await supabase.rpc('apply_wallet_balance_change', {
        p_user_id: payment.metadata.user_id,
        p_reference: payment.reference,
        p_amount_kobo: payment.amount,
        p_direction: 'credit',
      });

      if (error) throw error;
    }

    if (
      event?.event === 'transfer.success' &&
      typeof payment?.reference === 'string' &&
      Number.isSafeInteger(payment.amount) &&
      payment.amount > 0
    ) {
      const { data: transfer, error: lookupError } = await supabase
        .from('test_offline_transfers')
        .select('sender_user_id, amount_kobo')
        .eq('transaction_id', payment.reference)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!transfer) {
        return res.status(404).json({ success: false });
      }
      if (
        transfer.amount_kobo !== payment.amount ||
        !transfer.sender_user_id
      ) {
        return res.status(400).json({ success: false });
      }

      await debitSuccessfulTransfer({
        userId: transfer.sender_user_id,
        reference: payment.reference,
        amountKobo: payment.amount,
      });

      const { error: updateError } = await supabase
        .from('test_offline_transfers')
        .update({ paystack_status: 'success' })
        .eq('transaction_id', payment.reference);

      if (updateError) throw updateError;
    }

    if (
      ['transfer.failed', 'transfer.reversed'].includes(event?.event) &&
      typeof payment?.reference === 'string'
    ) {
      const { data: transfer, error: lookupError } = await supabase
        .from('test_offline_transfers')
        .select('sender_user_id, amount_kobo')
        .eq('transaction_id', payment.reference)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!transfer) return res.status(404).json({ success: false });

      await refundFailedTransfer({
        userId: transfer.sender_user_id,
        reference: payment.reference,
        amountKobo: Number(transfer.amount_kobo),
      });

      const { error } = await supabase
        .from('test_offline_transfers')
        .update({ paystack_status: event.event === 'transfer.reversed' ? 'reversed' : 'failed' })
        .eq('transaction_id', payment.reference);

      if (error) throw error;
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Paystack webhook processing error:', error.message);
    return res.status(500).json({ success: false });
  }
}
