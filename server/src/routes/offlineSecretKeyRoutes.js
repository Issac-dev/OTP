
import express from 'express';
import {
  registerOfflineKeys,
} from '../controllers/offlineSecretKeyController.js';

const router = express.Router();

router.post('/register', registerOfflineKeys);

export default router;
