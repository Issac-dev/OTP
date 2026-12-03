const DB_NAME = 'offlinepay-secure-storage';
const STORE_NAME = 'offline-keys';
const DB_VERSION = 1;
const OFFLINE_KEY_BATCH_SIZE = 10;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveKey(record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');

    transaction.objectStore(STORE_NAME).put(record);

    transaction.oncomplete = () => {
      db.close();
      resolve();
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function getStoredOfflineKeys(deviceId) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();

    request.onsuccess = () => {
      const keys = request.result.filter(
        (key) =>
          key.deviceId === deviceId &&
          key.status === 'available'
      );

      db.close();
      resolve(keys);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function getRetainedDeviceKeyIds(deviceId) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).getAll();

    request.onsuccess = () => {
      const ids = request.result
        .filter((key) => key.deviceId === deviceId && ['available', 'reserved'].includes(key.status))
        .map((key) => key.id);
      db.close();
      resolve(ids);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

function toPem(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  const base64 = btoa(binary);
  const lines = base64.match(/.{1,64}/g).join('\n');

  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

async function createDeviceKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'Ed25519',
    },
    true,
    ['sign', 'verify']
  );

  const publicKeyBuffer = await crypto.subtle.exportKey(
    'spki',
    keyPair.publicKey
  );

  const privateKeyBuffer = await crypto.subtle.exportKey(
    'pkcs8',
    keyPair.privateKey
  );

  const protectedPrivateKey = await crypto.subtle.importKey(
    'pkcs8',
    privateKeyBuffer,
    {
      name: 'Ed25519',
    },
    false,
    ['sign']
  );

  return {
    publicKeyPem: toPem(publicKeyBuffer),
    privateKey: protectedPrivateKey,
  };
}

export async function replenishOfflineKeys({
  apiUrl,
  accessToken,
  deviceId,
}) {
  if (!crypto.subtle) {
    throw new Error('This browser does not support Web Crypto.');
  }

  const existingKeys = await getStoredOfflineKeys(deviceId);

  if (existingKeys.length >= OFFLINE_KEY_BATCH_SIZE) {
    return existingKeys;
  }

  const savedKeys = [];
  const keysToCreate = OFFLINE_KEY_BATCH_SIZE - existingKeys.length;
  const retainedKeyIds = await getRetainedDeviceKeyIds(deviceId);

  // The database registration function accepts at most three keys per call.
  // Refill in small batches so the device can still stock up to ten keys.
  for (let offset = 0; offset < keysToCreate; offset += 3) {
    const batchSize = Math.min(3, keysToCreate - offset);
    const newKeys = [];

    for (let index = 0; index < batchSize; index += 1) {
      newKeys.push(await createDeviceKeyPair());
    }

    const response = await fetch(`${apiUrl}/offline-keys/register`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceId,
        retainedKeyIds: [...retainedKeyIds, ...savedKeys.map((key) => key.id)],
        publicKeys: newKeys.map((key) => key.publicKeyPem),
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || 'Could not register offline keys.'
      );
    }

    if (!Array.isArray(result.keys) || result.keys.length !== newKeys.length) {
      throw new Error(
        'The server registered a different number of keys than expected. Your already saved keys are still available.'
      );
    }

    for (let index = 0; index < result.keys.length; index += 1) {
      const keyId =
        typeof result.keys[index] === 'string'
          ? result.keys[index]
          : result.keys[index]?.id;

      if (!keyId) {
        throw new Error('The server returned an invalid key ID.');
      }

      const record = {
        id: keyId,
        deviceId,
        privateKey: newKeys[index].privateKey,
        status: 'available',
        createdAt: Date.now(),
      };

      await saveKey(record);
      savedKeys.push(record);
    }
  }

  return [...existingKeys, ...savedKeys];
}

export function getOfflinePayDeviceId() {
  let deviceId = localStorage.getItem('offlinepay_device_id');

  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem('offlinepay_device_id', deviceId);
  }

  return deviceId;
}
export async function updateOfflineKeyStatus(keyId, status) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(keyId);

    request.onsuccess = () => {
      const key = request.result;

      if (!key) {
        transaction.abort();
        return;
      }

      key.status = status;
      key.updatedAt = Date.now();

      store.put(key);
    };

    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      db.close();
      reject(new Error('Could not update offline key status.'));
    };
  });
}
