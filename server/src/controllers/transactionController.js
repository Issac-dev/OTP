
import { z } from 'zod';

import {
  syncOfflineTransaction,
  cancelOfflineTransaction,
  settleInternalTransfer
} from '../services/transactionService.js';

const payloadSchema = z.object({
  version: z.literal(1),
  transactionId: z.string().uuid(),
  paymentType: z.enum(['internal_transfer', 'external_payout']),
  senderDeviceId: z.string().uuid(),
  recipientWalletId: z.string().uuid().nullable(),
  bankName: z.string().nullable(),
  accountNumber: z.string().nullable(),
  reservationId: z.string().uuid(),
  amountKobo: z.number().int().positive().max(5000000),
  currency: z.literal('NGN'),
  description: z.string().max(200),
  deviceCounter: z.number().int().positive(),
  reservationExpiresAt: z.string().datetime({ offset: true })
})
.strict()
.superRefine((data, ctx) => {
  if (data.paymentType === 'internal_transfer') {
    if (!data.recipientWalletId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['recipientWalletId'],
        message: 'Recipient wallet ID is required.'
      });
    }

    if (data.bankName !== null || data.accountNumber !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['paymentType'],
        message: 'Internal transfers cannot contain bank details.'
      });
    }
  }

  if (data.paymentType === 'external_payout') {
    if (!data.bankName?.trim() || !/^\d{10}$/.test(data.accountNumber || '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['accountNumber'],
        message: 'Valid bank details are required.'
      });
    }

    if (data.recipientWalletId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['recipientWalletId'],
        message: 'Bank payouts cannot contain a recipient wallet ID.'
      });
    }
  }
});

export async function syncTransaction(req, res) {
  try {
    const validation = payloadSchema.safeParse(req.body?.payload);

    if (!validation.success || typeof req.body?.signature !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Invalid transaction synchronisation details.'
      });
    }

    // Preserve original payload property order for signature verification.
    const result = await syncOfflineTransaction(
      req.user.id,
      req.body.payload,
      req.body.signature
    );

    return res.status(200).json({
      success: true,
      message: 'Transaction synchronised.',
      transaction: result
    });
  } catch (error) {
    console.error('Transaction sync error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message || 'Transaction synchronisation failed.'
    });
  }
}

export async function cancelTransaction(req, res) {
  try {
    const validation = z.string().uuid().safeParse(
      req.params.transactionId
    );

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid transaction ID.'
      });
    }

    const result = await cancelOfflineTransaction(
      req.user.id,
      validation.data
    );

    return res.status(200).json({
      success: true,
      message: 'Transaction cancelled successfully.',
      cancellation: result
    });
  } catch (error) {
    console.error('Transaction cancellation error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message || 'Could not cancel transaction.'
    });
  }
}

// Internal backend settlement operation.
// Deliberately not exposed through a public client route.
export async function settleInternalTransferController(transactionId) {
  const validation = z.string().uuid().safeParse(transactionId);

  if (!validation.success) {
    throw new Error('Invalid transaction ID.');
  }

  return settleInternalTransfer(validation.data);
}
