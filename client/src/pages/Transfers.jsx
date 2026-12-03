
import { useEffect, useState } from 'react';

import {
  createOfflineTransferQr,
} from '../utils/offlineTransferQr';

import {
  getOfflinePayDeviceId,
  getStoredOfflineKeys,
  replenishOfflineKeys,
} from '../utils/offlineKeyStorage';
import { nigerianBanks } from '../data/nigerianBanks';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Transfers({ user, accessToken }) {
  const banks = nigerianBanks;
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [amount, setAmount] = useState('');

  const [deviceId, setDeviceId] = useState('');
  const [keys, setKeys] = useState([]);

  const [qrCode, setQrCode] = useState('');
  const [transferLink, setTransferLink] = useState('');
  const [transactionId, setTransactionId] = useState('');

  const [generating, setGenerating] = useState(false);
  const [replenishing, setReplenishing] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const selectedBank = banks.find(
    (bank) => bank.code === bankCode
  );

  // Initialize device ID and locally stored offline keys.
  useEffect(() => {
    async function initialize() {
      try {
        const currentDeviceId = getOfflinePayDeviceId();
        setDeviceId(currentDeviceId);

        const storedKeys = await getStoredOfflineKeys(
          currentDeviceId
        );

        setKeys(storedKeys);
      } catch (err) {
        console.error(err);
        setError('Could not load offline authorization keys.');
      }
    }

    initialize();
  }, []);

  // Refresh the locally available key count.
  async function refreshKeys() {
    if (!deviceId) return;

    try {
      const storedKeys = await getStoredOfflineKeys(deviceId);
      setKeys(storedKeys);
    } catch (err) {
      console.error(err);
      setError('Could not refresh offline keys.');
    }
  }

  // Replenishment requires an authenticated online session.
  async function handleReplenishKeys() {
    if (!user?.id || !accessToken) {
      setError(
        'Please sign in before replenishing offline keys.'
      );
      return;
    }

    if (!navigator.onLine) {
      setError('Connect to the internet to replenish keys.');
      return;
    }

    setReplenishing(true);
    setError('');
    setMessage('');

    try {
      const updatedKeys = await replenishOfflineKeys({
        apiUrl: API_URL,
        accessToken,
        deviceId,
      });

      setKeys(
        updatedKeys.filter((key) => key.status === 'available')
      );

      setMessage('Offline keys refreshed successfully.');
    } catch (err) {
      console.error(err);
      setError(err.message || 'Could not replenish offline keys.');
    } finally {
      setReplenishing(false);
    }
  }

  // Generate a signed offline QR using an IndexedDB CryptoKey.
  async function generateTransferQR(event) {
    event.preventDefault();

    setError('');
    setMessage('');
    setQrCode('');
    setTransferLink('');
    setTransactionId('');

    if (!user?.id) {
      setError('Please sign in before creating a transfer.');
      return;
    }

    if (!deviceId) {
      setError('Device identification is unavailable.');
      return;
    }

    if (!selectedBank) {
      setError('Select a recipient bank.');
      return;
    }

    const amountKobo = Math.round(Number(amount) * 100);

    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo < 100 ||
      amountKobo > 5000000
    ) {
      setError(
        'Enter a valid transfer amount between ₦1 and ₦50,000.'
      );
      return;
    }

    if (keys.length === 0) {
      setError(
        'No available offline keys. Replenish your keys while online.'
      );
      return;
    }

    setGenerating(true);

    try {
      const result = await createOfflineTransferQr({
        senderId: user.id,
        deviceId,
        bankCode: selectedBank.code,
        bankName: selectedBank.name,
        accountNumber,
        amountNaira: amount,
      });

      setQrCode(result.qrImage);
      setTransferLink(result.qrUrl);
      setTransactionId(result.transactionId);

      await refreshKeys();

      setMessage(
        'Offline transfer QR generated. The recipient can submit it when connected.'
      );
    } catch (err) {
      console.error(err);
      setError(
        err.message || 'Could not generate the transfer QR.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function copyLink() {
    if (!transferLink) return;

    try {
      await navigator.clipboard.writeText(transferLink);
      setMessage('Transfer link copied.');
    } catch {
      setError('Could not copy the transfer link.');
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold">
          Create Offline Transfer
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Enter recipient details and generate a signed transfer QR.
        </p>
      </header>

      {/* Offline key status */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            Offline authorization keys
          </h2>

          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
            {keys.length} / 10 available
          </span>
        </div>

        <p className="text-sm leading-6 text-slate-500">
          Your private keys stay on this device. Keep up to 10 one-time keys ready so QR codes can be created without a connection.
        </p>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleReplenishKeys}
            disabled={replenishing || !navigator.onLine}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
          >
            {replenishing ? 'Replenishing...' : 'Replenish keys'}
          </button>

          <button
            type="button"
            onClick={refreshKeys}
            className="rounded-lg border px-4 py-2 text-sm font-medium"
          >
            Refresh
          </button>
        </div>
      </section>

      {/* Transfer form */}
      <form
        onSubmit={generateTransferQR}
        className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <div>
          <label className="mb-2 block text-sm font-medium">
            Recipient bank
          </label>

          <select
            value={bankCode}
            onChange={(event) => {
              setBankCode(event.target.value);
              setMessage('');
            }}
            className="w-full rounded-lg border p-3"
            required
          >
            <option value="">
              Select bank
            </option>

            {banks.map((bank) => (
              <option key={bank.code} value={bank.code}>
                {bank.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium">
            Account number
          </label>

          <input
            value={accountNumber}
            onChange={(event) => {
              setAccountNumber(
                event.target.value.replace(/\D/g, '').slice(0, 10)
              );
              setMessage('');
            }}
            inputMode="numeric"
            maxLength={10}
            placeholder="Enter 10-digit account number"
            className="w-full rounded-lg border p-3"
            required
          />
        </div>

        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Confirm the recipient’s bank and account number before generating the transfer.
        </p>

        <div>
          <label className="mb-2 block text-sm font-medium">
            Amount (NGN)
          </label>

          <input
            type="number"
            min="1"
            max="50000"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="Enter amount"
            className="w-full rounded-lg border p-3"
            required
          />
        </div>

        <button
          type="submit"
          disabled={
            generating ||
            keys.length === 0
          }
          className="w-full rounded-lg bg-sky-600 p-3 font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
        >
          {generating ? 'Generating QR...' : 'Generate Transfer QR'}
        </button>
      </form>

      {/* Feedback */}
      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-center text-sm text-red-700">
          {error}
        </p>
      )}

      {message && (
        <p className="rounded-lg bg-gray-100 p-3 text-center text-sm">
          {message}
        </p>
      )}

      {/* Generated QR */}
      {qrCode && (
        <section className="space-y-4 rounded-xl border bg-white p-6 text-center">
          <h2 className="text-lg font-bold">
            Transfer QR Code
          </h2>

          <img
            src={qrCode}
            alt="Offline transfer QR code"
            className="mx-auto w-72 max-w-full"
          />

          <div className="space-y-2 text-left text-sm">
            <p>
              <strong>Bank:</strong> {selectedBank?.name}
            </p>

            <p>
              <strong>Account:</strong> {accountNumber}
            </p>

            <p>
              <strong>Amount:</strong> ₦
              {Number(amount).toLocaleString('en-NG', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>

            <p className="break-all">
              <strong>Reference:</strong> {transactionId}
            </p>
          </div>

          <p className="text-sm text-gray-500">
            QR prepared. The recipient must be online to submit the transfer.
          </p>

          <button
            type="button"
            onClick={copyLink}
            className="w-full rounded-lg border p-3 font-medium"
          >
            Copy transfer link
          </button>
        </section>
      )}
    </main>
  );
}
