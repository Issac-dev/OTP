
import { z } from 'zod';
import { claimOfflinePayment } from '../services/claimService.js';

const claimSchema = z.object({
  transactionId: z.string().uuid()
});

export async function claimPayment(req, res) {
  try {
    const validation = claimSchema.safeParse({
      transactionId: req.body.transactionId
    });

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid transaction ID'
      });
    }

    const result = await claimOfflinePayment(
      req.user.id,
      validation.data.transactionId
    );

    return res.status(200).json(result);
  } catch (error) {
    console.error('Payment claim error:', error.message);

    return res.status(400).json({
      success: false,
      message: error.message || 'Payment claim failed'
    });
  }
}
