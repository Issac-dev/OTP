
import { z } from 'zod';
import {
  registerDevice,
  getUserDevices
} from '../services/deviceService.js';
import { getDevicePublicKey } from '../services/deviceService.js';

const deviceSchema = z.object({
  deviceName: z.string().trim().min(1).max(100),
  publicKey: z.object({
    kty: z.literal('EC'),
    crv: z.literal('P-256'),
    x: z.string().min(1),
    y: z.string().min(1),
    ext: z.boolean().optional(),
    key_ops: z.array(z.string()).optional()
  })
});

export async function createDevice(req, res) {
  try {
    const parsed = deviceSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid device registration data'
      });
    }

    const { deviceName, publicKey } = parsed.data;

    const device = await registerDevice(
      req.user.id,
      deviceName,
      publicKey
    );

    return res.status(201).json({
      success: true,
      device
    });

  } catch (error) {
    console.error('Device registration error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Could not register device'
    });
  }
}

export async function listDevices(req, res) {
  try {
    const devices = await getUserDevices(req.user.id);

    return res.status(200).json({
      success: true,
      devices
    });

  } catch (error) {
    console.error('Device retrieval error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Could not retrieve devices'
    });
  }
}
export async function fetchDevicePublicKey(req, res) {
  try {
    const { deviceId } = req.params;

    const result = await getDevicePublicKey(deviceId);

    return res.status(200).json({
      success: true,
      device: result
    });
  } catch (error) {
    return res.status(404).json({
      success: false,
      message: error.message || 'Could not retrieve device public key.'
    });
  }
}
