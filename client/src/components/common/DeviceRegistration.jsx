
import { useEffect, useState } from 'react';
import { generateDeviceKeys } from '../../modules/crypto/cryptoEngine';
import {
  saveDeviceKey,
  getDeviceKey
} from '../../services/database';
import {
  registerDevice,
  getRegisteredDevices
} from '../../services/device';

export default function DeviceRegistration({ accessToken }) {
  const [device, setDevice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function checkDevice() {
      try {
        const localDevice = await getDeviceKey();

        if (localDevice?.deviceId) {
          setDevice(localDevice);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setChecking(false);
      }
    }

    checkDevice();
  }, []);

  async function handleRegistration() {
    setLoading(true);
    setError('');
    setMessage('');

    try {
      // Reuse a locally saved key if registration needs retrying.
      let localDevice = await getDeviceKey();
      let publicKey;

      if (localDevice?.deviceId) {
        setDevice(localDevice);
        setMessage('This device is already registered.');
        return;
      }

      if (localDevice?.privateKey && localDevice?.publicKey) {
        publicKey = localDevice.publicKey;
      } else {
        publicKey = await generateDeviceKeys();
        localDevice = await getDeviceKey();
      }

      const registeredDevice = await registerDevice(
        accessToken,
        'My OfflinePay Device',
        publicKey
      );

      const updatedRecord = {
        ...localDevice,
        deviceId: registeredDevice.id,
        deviceName: registeredDevice.device_name
      };

      await saveDeviceKey(updatedRecord);

      setDevice(updatedRecord);
      setMessage('Your device has been registered successfully.');

    } catch (err) {
      setError(err.message || 'Device registration failed.');
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return <p className="text-sm text-slate-500">Checking device...</p>;
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 mt-6">
      <h3 className="font-semibold text-slate-900">
        Device security
      </h3>

      <p className="text-sm text-slate-500 mt-2">
        Register this browser as a trusted device for offline payments.
      </p>

      {device ? (
        <div className="mt-4">
          <div className="text-sm text-green-700 bg-green-50 rounded-lg p-3">
            Device registered successfully.
          </div>

          <p className="text-xs text-slate-500 mt-3 break-all">
            Device ID: {device.deviceId}
          </p>
        </div>
      ) : (
        <button
          onClick={handleRegistration}
          disabled={loading}
          className="mt-5 bg-sky-600 text-white px-5 py-3 rounded-lg text-sm font-semibold transition hover:bg-sky-700 disabled:opacity-50"
        >
          {loading ? 'Registering device...' : 'Register this device'}
        </button>
      )}

      {message && (
        <p className="text-sm text-green-700 mt-3">{message}</p>
      )}

      {error && (
        <p className="text-sm text-red-600 mt-3">{error}</p>
      )}
    </div>
  );
}
