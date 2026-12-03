import express from 'express';
import { authenticateUser } from '../middleware/auth.js';

import {
  createDevice,
  listDevices,
  fetchDevicePublicKey
} from '../controllers/deviceController.js';

const router = express.Router();

router.post('/', authenticateUser, createDevice);

router.get('/', authenticateUser, listDevices);

router.get(
  '/:deviceId/public-key',
  authenticateUser,
  fetchDevicePublicKey
);

export default router;