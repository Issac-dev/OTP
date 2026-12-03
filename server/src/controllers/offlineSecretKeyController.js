
import { supabase } from '../config/supabase.js';
import {
  registerOfflinePublicKeys,
} from '../services/offlineSecretKeyService.js';

export async function registerOfflineKeys(req, res) {
  try {
    // Authenticate the request
    const authHeader = req.headers.authorization || '';

    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is required.',
      });
    }

    const accessToken = authHeader.slice(7);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(accessToken);

    if (authError || !user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired authentication token.',
      });
    }

    // Validate request body
    const { deviceId, publicKeys, retainedKeyIds } = req.body || {};

    if (
      typeof deviceId !== 'string' ||
      deviceId.trim().length < 8 ||
      deviceId.trim().length > 200
    ) {
      return res.status(400).json({
        success: false,
        message: 'A valid device ID is required.',
      });
    }

    if (
      !Array.isArray(publicKeys) ||
      publicKeys.length < 1 ||
      publicKeys.length > 3
    ) {
      return res.status(400).json({
        success: false,
        message: 'Submit between 1 and 3 public keys per request.',
      });
    }

    const validKeys = publicKeys.every(
      (key) =>
        typeof key === 'string' &&
        key.includes('-----BEGIN PUBLIC KEY-----') &&
        key.length <= 2000
    );

    if (!validKeys) {
      return res.status(400).json({
        success: false,
        message: 'One or more public keys are invalid.',
      });
    }

    if (
      !Array.isArray(retainedKeyIds) ||
      retainedKeyIds.length > 1000 ||
      !retainedKeyIds.every((id) =>
        typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'The retained offline key list is invalid.',
      });
    }

    // Register public keys
    const registeredKeys = await registerOfflinePublicKeys(
      user.id,
      deviceId.trim(),
      publicKeys,
      retainedKeyIds
    );

    return res.status(201).json({
      success: true,
      message: 'Offline authorization keys registered successfully.',
      keys: registeredKeys,
    });
  } catch (error) {
    console.error('Register offline keys error:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Could not register offline keys.',
    });
  }
}
