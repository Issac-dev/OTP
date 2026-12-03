
import { z } from 'zod';
import { getAppUrl } from '../config/appUrl.js';

import {
  createGuestPaymentRequest,
  initializeGuestCheckout,
  verifyGuestCheckout
} from '../services/guestReceiveService.js';

const createSchema = z.object({
  amountKobo: z.number().int().min(100).max(5000000),
  description: z.string().max(120).optional()
});

const checkoutSchema = z.object({
  email: z.string().email()
});

export async function createGuestRequest(req, res) {
  const parsed = createSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid payment amount or description.'
    });
  }

  try {
    const request = await createGuestPaymentRequest(
      req.user.id,
      parsed.data.amountKobo,
      parsed.data.description
    );

    return res.status(201).json({
      success: true,
      request
    });
  } catch (error) {
    console.error('Guest request error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Could not create payment request.'
    });
  }
}

export async function getGuestRequest(req, res) {
  try {
    const { data, error } = await (await import('../config/supabase.js'))
      .supabase
      .from('test_guest_payment_requests')
      .select('id, amount_kobo, description, status, expires_at')
      .eq('id', req.params.requestId)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .single();

    if (error || !data) {
      return res.status(404).json({
        success: false,
        message: 'Payment request not found or expired.'
      });
    }

    return res.json({ success: true, request: data });
  } catch {
    return res.status(500).json({
      success: false,
      message: 'Could not retrieve payment request.'
    });
  }
}

export async function startGuestCheckout(req, res) {
  const parsed = checkoutSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Enter a valid email address.'
    });
  }

  try {
    const result = await initializeGuestCheckout(
      req.params.requestId,
      parsed.data.email,
      getAppUrl(req.get('origin'))
    );

    return res.json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Guest checkout error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message
    });
  }
}

export async function verifyGuestPayment(req, res) {
  try {
    const result = await verifyGuestCheckout(req.params.reference);

    return res.json(result);
  } catch (error) {
    console.error('Guest verification error:', error.message);

    return res.status(400).json({
      success: false,
      message: 'Test payment verification failed.'
    });
  }
}
