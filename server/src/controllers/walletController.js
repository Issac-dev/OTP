
import { z } from 'zod';
import { randomUUID } from 'node:crypto';

import { supabase } from '../config/supabase.js';
import { getUserWallet } from '../services/walletService.js';

import {
  initializeTestPayment,
  verifyTestPayment
} from '../services/paystackService.js';

const fundingSchema = z.object({
  amountKobo: z.number().int().min(100).max(5000000)
});

function requireLivePaystack() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey?.startsWith('sk_live_')) {
    throw new Error('Wallet funding requires a live Paystack secret key.');
  }
}

export async function fetchWallet(req, res) {
  try {
    const wallet = await getUserWallet(req.user.id);

    return res.status(200).json({
      success: true,
      wallet: {
        id: wallet.id,
        balance_kobo: wallet.balance_kobo,
        currency: wallet.currency,
        created_at: wallet.created_at
      }
    });
  } catch (error) {
    console.error('Wallet retrieval error:', error.message);

    return res.status(404).json({
      success: false,
      message: 'Wallet not found'
    });
  }
}

// Initialize a Paystack funding transaction.
export async function initializeWalletFunding(req, res) {
  try {
    requireLivePaystack();
    const validation = fundingSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid funding amount',
        errors: validation.error.flatten()
      });
    }

    const email = req.user.email;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Authenticated account email is required'
      });
    }

    const reference = `offlinepay_test_${randomUUID()}`;

    const appUrl = (process.env.CLIENT_URL || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`) || '').replace(/\/$/, '');
    if (!appUrl || (process.env.NODE_ENV === 'production' && /^https?:\/\/localhost(?::\d+)?$/i.test(appUrl))) {
      throw new Error('CLIENT_URL must be set to the deployed app URL.');
    }

    const payment = await initializeTestPayment({
  email,
  userId: req.user.id,
  amountKobo: validation.data.amountKobo,
  reference,
  callbackUrl: `${appUrl}/wallet/funding/callback`
});

    return res.status(200).json({
      success: true,
      message: 'Paystack payment initialized',
      reference,
      authorizationUrl: payment.authorization_url,
      accessCode: payment.access_code
    });
  } catch (error) {
    console.error('Funding initialization error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message || 'Could not initialize Paystack payment'
    });
  }
}

// Verify the Paystack payment before crediting the main wallet.
export async function verifyWalletFunding(req, res) {
  try {
    requireLivePaystack();
    const reference = req.params.reference;

    if (
      typeof reference !== 'string' ||
      !reference.startsWith('offlinepay_test_')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment reference'
      });
    }

    const payment = await verifyTestPayment(reference);

    if (
      payment.status !== 'success' ||
      payment.currency !== 'NGN' ||
      !Number.isSafeInteger(payment.amount) ||
      payment.amount <= 0 ||
      payment.amount > 5000000 ||
      payment.metadata?.user_id !== req.user.id ||
      payment.metadata?.environment !== 'offlinepay_test'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Paystack payment verification failed'
      });
    }

    const { data, error } = await supabase.rpc(
      'apply_wallet_balance_change',
      {
        p_user_id: req.user.id,
        p_reference: reference,
        p_amount_kobo: payment.amount,
        p_direction: 'credit'
      }
    );

    if (error) {
      throw error;
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified and wallet credited',
      funding: data
    });
  } catch (error) {
    console.error('Funding verification error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message || 'Could not verify Paystack payment'
    });
  }
}
export async function fetchTestWalletBalance(req, res) {
  try {
    const { data, error } = await supabase
      .from('test_wallet_balances')
      .select('balance_kobo, currency, updated_at')
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error) throw error;

    return res.status(200).json({
      success: true,
      testWallet: {
        balance_kobo: data?.balance_kobo ?? 0,
        currency: data?.currency ?? 'NGN',
        updated_at: data?.updated_at ?? null,
        environment: 'test'
      }
    });
  } catch (error) {
    console.error('Test wallet retrieval error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Could not retrieve test wallet balance'
    });
  }
}

export async function fetchTestFundingHistory(req, res) {
  try {
    const { data, error } = await supabase
      .from('wallet_balance_events')
      .select('reference, amount_kobo, created_at')
      .eq('user_id', req.user.id)
      .eq('direction', 'credit')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;

    return res.status(200).json({
      success: true,
      transactions: (data || []).map((funding) => ({
        ...funding,
        currency: 'NGN',
        status: 'success'
      }))
    });
  } catch (error) {
    console.error('Test funding history error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Could not retrieve test funding history'
    });
  }
}
