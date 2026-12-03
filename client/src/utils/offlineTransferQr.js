import QRCode from 'qrcode';

import {
  getStoredOfflineKeys,
  updateOfflineKeyStatus,
} from './offlineKeyStorage.js';
import { getPublicAppUrl } from './publicAppUrl.js';

function encodeBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function createOfflineTransferQr({
  senderId,
  deviceId,
  bankCode,
  bankName,
  accountNumber,
  amountNaira,
}) {
  if (!senderId || !deviceId) {
    throw new Error('Sender and device information are required.');
  }

  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error('Enter a valid 10-digit Nigerian account number.');
  }

  if (!bankCode || !bankName) {
    throw new Error('Select a recipient bank before continuing.');
  }

  const amountKobo = Math.round(Number(amountNaira) * 100);

  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < 100 ||
    amountKobo > 5000000
  ) {
    throw new Error('Enter a valid amount between ₦1 and ₦50,000.');
  }

  const keys = await getStoredOfflineKeys(deviceId);

  const availableKey = keys.find(
    (key) => key.status === 'available'
  );

  if (!availableKey) {
    throw new Error(
      'No available offline authorization keys. Connect to the internet to replenish them.'
    );
  }

  // Reserve the key locally before creating the QR.
  // A reserved key must never be reused for another transfer.
  await updateOfflineKeyStatus(availableKey.id, 'reserved');

  const transactionId = crypto.randomUUID();

  const payload = {
    version: 1,
    transactionId,
    senderId,
    deviceId,
    keyId: availableKey.id,
    bankCode,
    bankName,
    accountNumber,
    amountKobo,
    currency: 'NGN',
    expiresAt: new Date(
      Date.now() + 15 * 60 * 1000
    ).toISOString(),
  };

  const payloadString = JSON.stringify(payload);

  try {
    const signatureBuffer = await crypto.subtle.sign(
      {
        name: 'Ed25519',
      },
      availableKey.privateKey,
      new TextEncoder().encode(payloadString)
    );

    const signature = toHex(signatureBuffer);

    const encodedPayload = encodeBase64Url(payloadString);

    const qrUrl = new URL(
      `/pay/${transactionId}`,
      getPublicAppUrl()
    );

    qrUrl.searchParams.set('payload', encodedPayload);
    qrUrl.searchParams.set('signature', signature);

    const qrImage = await QRCode.toDataURL(
      qrUrl.toString(),
      {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
      }
    );

    return {
      transactionId,
      payload,
      qrUrl: qrUrl.toString(),
      qrImage,
      keyId: availableKey.id,
      status: 'prepared',
    };
  } catch (error) {
    // Keep the key reserved even if QR generation fails.
    // This avoids accidentally reusing an authorization key.
    throw new Error(
      `Could not create transfer QR: ${error.message}`
    );
  }
}
