
const API_URL = import.meta.env.VITE_API_URL || '/api';

export async function registerDevice(accessToken, deviceName, publicKey) {
  const response = await fetch(`${API_URL}/devices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({
      deviceName,
      publicKey
    })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Device registration failed');
  }

  return result.device;
}

export async function getRegisteredDevices(accessToken) {
  const response = await fetch(`${API_URL}/devices`, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Could not retrieve devices');
  }

  return result.devices;
}


export async function getDevicePublicKey(accessToken, deviceId) {
  const response = await fetch(
    `${API_URL}/devices/${deviceId}/public-key`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || 'Could not retrieve device public key.'
    );
  }

  return result.device;
}
