
import { useEffect, useState } from 'react';
import { getDeviceKey } from '../../services/database';
import { createOfflineReservation } from '../../services/reservation';
import { saveOfflineReservation } from '../../services/database';

export default function OfflineReservation({
  accessToken,
  onReserved
}) {
  const [deviceId, setDeviceId] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function loadDevice() {
      try {
        const device = await getDeviceKey();

        if (device?.deviceId) {
          setDeviceId(device.deviceId);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setChecking(false);
      }
    }

    loadDevice();
  }, []);

  async function handleReservation(event) {
    event.preventDefault();

    setError('');
    setMessage('');

    if (!deviceId) {
      setError('Register this device before reserving funds.');
      return;
    }

    const nairaAmount = Number(amount);

    if (!Number.isFinite(nairaAmount) || nairaAmount <= 0) {
      setError('Enter a valid reservation amount.');
      return;
    }

    if (nairaAmount > 50000) {
      setError('Your reservation cannot exceed ₦50,000.');
      return;
    }

    if (Math.round(nairaAmount * 100) !== nairaAmount * 100) {
      setError('Enter an amount with no more than two decimal places.');
      return;
    }

    const amountKobo = Math.round(nairaAmount * 100);

    setLoading(true);

    try {
      const reservation = await createOfflineReservation(
        accessToken,
        deviceId,
        amountKobo
      );
      await saveOfflineReservation({
  id: reservation.reservation_id,
  deviceId,
  allocatedKobo: reservation.allocated_kobo,
  spentKobo: 0,
  remainingKobo: reservation.allocated_kobo,
  status: 'active',
  expiresAt: reservation.expires_at,
  createdAt: new Date().toISOString()
});

      setMessage(
        `Successfully reserved ₦${nairaAmount.toLocaleString('en-NG', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })} for offline payments.`
      );

      setAmount('');

      if (onReserved) {
        await onReserved(reservation);
      }
    } catch (err) {
      setError(err.message || 'Reservation failed.');
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <p className="text-sm text-slate-500 mt-6">
        Checking registered device...
      </p>
    );
  }

  return (
    <div className="mt-6 bg-white border border-slate-200 rounded-xl p-6">
      <h3 className="font-semibold text-slate-900">
        Reserve offline funds
      </h3>

      <p className="text-sm text-slate-500 mt-2">
        Move part of your available wallet balance into your offline
        payment allocation. Your maximum allocation is ₦50,000.
      </p>

      {!deviceId ? (
        <p className="text-sm text-amber-700 bg-amber-50 p-3 rounded-lg mt-4">
          Register this device before reserving offline funds.
        </p>
      ) : (
        <form onSubmit={handleReservation} className="mt-5">
          <label
            htmlFor="reservationAmount"
            className="block text-sm font-medium text-slate-700 mb-2"
          >
            Amount to reserve (₦)
          </label>

          <input
            id="reservationAmount"
            type="number"
            min="0.01"
            max="50000"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="e.g. 10000"
            className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
            required
          />

          <button
            type="submit"
            disabled={loading || !amount}
            className="mt-4 bg-sky-600 text-white px-5 py-3 rounded-lg text-sm font-semibold transition hover:bg-sky-700 disabled:opacity-50"
          >
            {loading ? 'Reserving funds...' : 'Reserve funds'}
          </button>
        </form>
      )}

      {message && (
        <p className="text-sm text-green-700 bg-green-50 p-3 rounded-lg mt-4">
          {message}
        </p>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg mt-4">
          {error}
        </p>
      )}
    </div>
  );
}
