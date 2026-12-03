
import { z } from 'zod';
import { getAppUrl } from '../config/appUrl.js';

import {
  issueGuestClaimToken,
  initializeGuestTestCheckout,
  verifyGuestTestCheckout as verifyGuestTestCheckoutService
} from '../services/guestPaymentService.js';

const paramsSchema = z.object({
  transactionId: z.string().uuid()
});

const tokenSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i),
  email: z.string().email()
});

export async function issueGuestPaymentToken(req, res) {
  const validation = paramsSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid transaction ID.'
    });
  }

  try {
    const result = await issueGuestClaimToken(
      validation.data.transactionId,
      req.user.id
    );

    return res.status(200).json({
      success: true,
      token: result.token,
      expiresAt: result.expiresAt
    });
  } catch (error) {
    console.error('Guest token issuance error:', error.message);

    return res.status(400).json({
      success: false,
      message: 'Could not create a guest payment link.'
    });
  }
}

export async function startGuestTestCheckout(req, res) {
  const params = paramsSchema.safeParse(req.params);
  const body = tokenSchema.safeParse(req.body);

  if (!params.success || !body.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid payment link, token, or email.'
    });
  }

  try {
    const result = await initializeGuestTestCheckout(
      params.data.transactionId,
      body.data.token,
      body.data.email,
      getAppUrl(req.get('origin'))
    );

    return res.status(200).json({
      success: true,
      reference: result.reference,
      authorizationUrl: result.authorizationUrl
    });
  } catch (error) {
    console.error('Guest Paystack initialization error:', error.message);

    return res.status(400).json({
      success: false,
      message:
        error.message || 'Could not initialize Paystack test checkout.'
    });
  }
}

export async function verifyGuestTestCheckout(req, res) {
  const params = z.object({
    transactionId: z.string().uuid(),
    reference: z.string().regex(/^offlinepay_test_[a-f0-9]+$/i)
  }).safeParse(req.params);

  if (!params.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid verification details.'
    });
  }

  try {
    const result = await verifyGuestTestCheckoutService(
      params.data.reference,
      params.data.transactionId
    );

    return res.status(200).json({
      success: true,
      message: 'Paystack test payment verified.',
      payment: result
    });
  } catch (error) {
    console.error('Guest Paystack verification error:', error.message);

    return res.status(400).json({
      success: false,
      message: 'Paystack test payment could not be verified.'
    });
  }
}
