
import express from 'express';

import {
  createGuestRequest,
  getGuestRequest,
  startGuestCheckout,
  verifyGuestPayment
} from '../controllers/guestReceiveController.js';

import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();

router.post('/requests', authenticateUser, createGuestRequest);
router.get('/requests/:requestId', getGuestRequest);
router.post('/requests/:requestId/checkout', startGuestCheckout);
router.get('/verify/:reference', verifyGuestPayment);

export default router;
