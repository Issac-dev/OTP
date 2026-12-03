
import { saveDeviceKey, getDeviceKey } from '../../services/database';

// Generate a new ECDSA P-256 key pair.
export async function generateDeviceKeys() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256'
    },
    true,
    ['sign', 'verify']
  );

  // Export the public key for backend registration.
  const publicKey = await crypto.subtle.exportKey(
    'jwk',
    keyPair.publicKey
  );

  // Export private key temporarily so it can be re-imported
  // as non-extractable before local storage.
  const privateJwk = await crypto.subtle.exportKey(
    'jwk',
    keyPair.privateKey
  );

  const protectedPrivateKey = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    {
      name: 'ECDSA',
      namedCurve: 'P-256'
    },
    false,
    ['sign']
  );

  // Store the non-extractable CryptoKey in IndexedDB.
  await saveDeviceKey({
    privateKey: protectedPrivateKey,
    publicKey,
    createdAt: new Date().toISOString()
  });

  return publicKey;
}

// Sign a payment payload.
export async function signPayload(payload) {
  const device = await getDeviceKey();

  if (!device?.privateKey) {
    throw new Error('No registered device key found.');
  }

  const encodedPayload = new TextEncoder().encode(payload);

  const signature = await crypto.subtle.sign(
    {
      name: 'ECDSA',
      hash: 'SHA-256'
    },
    device.privateKey,
    encodedPayload
  );

  return btoa(
    String.fromCharCode(...new Uint8Array(signature))
  );
}

// Verify a signature using a public key.
export async function verifyPayload(payload, signature, publicKeyJwk) {
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    publicKeyJwk,
    {
      name: 'ECDSA',
      namedCurve: 'P-256'
    },
    true,
    ['verify']
  );

  const signatureBytes = Uint8Array.from(
    atob(signature),
    char => char.charCodeAt(0)
  );

  return crypto.subtle.verify(
    {
      name: 'ECDSA',
      hash: 'SHA-256'
    },
    publicKey,
    signatureBytes,
    new TextEncoder().encode(payload)
  );
}
