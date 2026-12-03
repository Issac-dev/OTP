import express from 'express';
import { authenticateUser } from '../middleware/auth.js';

import {
  issueGuestPaymentToken
} from '../controllers/guestPaymentController.js';

import {
  fetchWallet,
  fetchTestWalletBalance,
  fetchTestFundingHistory,
  initializeWalletFunding,
  verifyWalletFunding
} from '../controllers/walletController.js';

import {
  syncTransaction,
  cancelTransaction
} from '../controllers/transactionController.js';

import {
  claimPayment
} from '../controllers/claimController.js';

const router = express.Router();

router.get('/', authenticateUser, fetchWallet);

router.post(
  '/funding/initialize',
  authenticateUser,
  initializeWalletFunding
);

router.get(
  '/funding/verify/:reference',
  authenticateUser,
  verifyWalletFunding
);

router.get('/test-balance', authenticateUser, fetchTestWalletBalance);

router.post(
  '/transactions/sync',
  authenticateUser,
  syncTransaction
);

router.get(
  '/funding/history',
  authenticateUser,
  fetchTestFundingHistory
);

router.post(
  '/transactions/:transactionId/cancel',
  authenticateUser,
  cancelTransaction
);

router.post(
  '/transactions/claim',
  authenticateUser,
  claimPayment
);

router.post(
  '/transactions/:transactionId/guest-token',
  authenticateUser,
  issueGuestPaymentToken
);

export default router;
