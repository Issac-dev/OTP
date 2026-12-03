import express from 'express';

import {
  startGuestTestCheckout,
  verifyGuestTestCheckout
} from '../controllers/guestPaymentController.js';

const router = express.Router();

router.post('/:transactionId/checkout', startGuestTestCheckout);

router.get(
  '/:transactionId/verify/:reference',
  verifyGuestTestCheckout
);

export default router;