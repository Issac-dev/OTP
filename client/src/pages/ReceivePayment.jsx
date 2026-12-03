
import { useState } from 'react';
import QRCode from 'qrcode';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function ReceivePayment({ accessToken }) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [request, setRequest] = useState(null);
  const [qrCode, setQrCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function createRequest(event) {
    event.preventDefault();
    setError('');
    setRequest(null);
    setQrCode('');

    const naira = Number(amount);

    if (!Number.isFinite(naira) || naira < 1 || naira > 50000) {
      setError('Enter an amount between ₦1 and ₦50,000.');
      return;
    }

    if (!accessToken) {
      setError('Your session is unavailable. Please sign in again.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/guest/receive/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          amountKobo: Math.round(naira * 100),
          description
        })
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Could not create payment request.');
      }

      const paymentRequest = result.request;
      const guestUrl = `${window.location.origin}/guest/receive/${paymentRequest.id}`;
      const qr = await QRCode.toDataURL(guestUrl, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'H'
      });

      setRequest(paymentRequest);
      setQrCode(qr);
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Receive Payment</h1>
        <p className="mt-2 text-sm text-gray-500">
          Create a test payment request and share its QR code with a guest.
        </p>
      </div>

      <form onSubmit={createRequest} className="space-y-4 rounded-xl border p-5">
        <div>
          <label className="mb-2 block text-sm font-medium">
            Amount (NGN)
          </label>
          <input
            type="number"
            min="1"
            max="50000"
            step="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 1000"
            className="w-full rounded-lg border p-3"
            required
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium">
            Description (optional)
          </label>
          <input
            type="text"
            maxLength="120"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this payment for?"
            className="w-full rounded-lg border p-3"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-sky-600 px-4 py-3 font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
        >
          {loading ? 'Creating request...' : 'Generate Payment QR'}
        </button>
      </form>

      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {request && qrCode && (
        <section className="space-y-4 rounded-xl border p-6 text-center">
          <h2 className="text-lg font-semibold">Payment QR Generated</h2>

          <p className="text-3xl font-bold">
            ₦{(request.amount_kobo / 100).toLocaleString('en-NG')}
          </p>

          {request.description && (
            <p className="text-sm text-gray-500">{request.description}</p>
          )}

          <img
            src={qrCode}
            alt="Guest payment QR code"
            className="mx-auto h-64 w-64"
          />

          <p className="text-sm text-gray-500">
            Ask the guest to scan this QR code to open the test payment page.
          </p>

          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(
              `${window.location.origin}/guest/receive/${request.id}`
            )}
            className="w-full rounded-lg border px-4 py-3 font-medium"
          >
            Copy Payment Link
          </button>

          <p className="text-xs text-gray-400">
            This is a test-mode payment request. It expires at{' '}
            {new Date(request.expires_at).toLocaleString()}.
          </p>
        </section>
      )}
    </main>
  );
}
