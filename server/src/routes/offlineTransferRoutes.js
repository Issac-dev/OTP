
import express from 'express';

import {
  getBanks,
  resolveAccount,
  processGuestOfflineTransfer,
  getGuestOfflineTransferStatus,
} from '../controllers/offlineTransferController.js';

const router = express.Router();

// Bank list used by the sender's transfer form.
router.get('/banks', getBanks);

// Account lookup used before generating the QR code.
router.post('/resolve-account', resolveAccount);

// Public receiver endpoint: no OfflinePay account or login required.
router.post('/process', processGuestOfflineTransfer);
router.get('/status/:transactionId', getGuestOfflineTransferStatus);

export default router;
