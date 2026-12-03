
import { useEffect, useState } from 'react';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function GuestReceive({ requestId }) {
  const [request, setRequest] = useState(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState('');
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadRequest() {
      try {
        const response = await fetch(
          `${API_URL}/guest/receive/requests/${requestId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Payment request unavailable.');
        }

        if (!cancelled) setRequest(result.request);
      } catch (error) {
        if (!cancelled) setMessage(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadRequest();

    return () => {
      cancelled = true;
    };
  }, [requestId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference');

    if (!reference) return;

    let cancelled = false;

    async function verifyPayment() {
      setProcessing(true);
      setMessage('Verifying your Paystack test payment...');

      try {
        const response = await fetch(
          `${API_URL}/guest/receive/verify/${encodeURIComponent(reference)}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Payment verification failed.');
        }

        if (!cancelled) {
          setVerified(true);
          setMessage('Test payment verified successfully.');
        }
      } catch (error) {
        if (!cancelled) setMessage(error.message);
      } finally {
        if (!cancelled) setProcessing(false);
      }
    }

    verifyPayment();

    return () => {
      cancelled = true;
    };
  }, [requestId]);

  async function proceedToCheckout(event) {
    event.preventDefault();

    setProcessing(true);
    setMessage('');

    try {
      const response = await fetch(
        `${API_URL}/guest/receive/requests/${requestId}/checkout`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ email: email.trim() })
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success || !result.authorizationUrl) {
        throw new Error(result.message || 'Could not start checkout.');
      }

      window.location.assign(result.authorizationUrl);
    } catch (error) {
      setMessage(error.message);
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        Loading payment request...
      </main>
    );
  }

  if (!request) {
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-bold">Payment request unavailable</h1>
        <p className="mt-3 text-sm text-gray-500">{message}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md space-y-6 p-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold">OfflinePay</h1>
        <p className="mt-2 text-sm text-gray-500">Guest payment</p>
      </div>

      <section className="rounded-xl border p-6 text-center">
        <p className="text-sm text-gray-500">Requested amount</p>

        <p className="mt-2 text-4xl font-bold">
          ₦{(Number(request.amount_kobo) / 100).toLocaleString('en-NG')}
        </p>

        {request.description && (
          <p className="mt-3 text-sm text-gray-500">
            {request.description}
          </p>
        )}
      </section>

      {verified ? (
        <section className="rounded-xl border p-6 text-center">
          <h2 className="text-xl font-semibold">Payment verified</h2>
          <p className="mt-2 text-sm text-gray-500">
            Your test payment was verified. The recipient's Test Wallet
            has been credited.
          </p>
        </section>
      ) : (
        <form onSubmit={proceedToCheckout} className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Your email address
            </label>

            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border p-3"
              required
            />
          </div>

          <button
            type="submit"
            disabled={processing}
            className="w-full rounded-lg bg-sky-600 p-3 font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
          >
            {processing ? 'Please wait...' : 'Continue to test checkout'}
          </button>
        </form>
      )}

      {message && (
        <p className="rounded-lg bg-gray-100 p-3 text-center text-sm">
          {message}
        </p>
      )}

      <p className="text-center text-xs text-gray-400">
        Sandbox demonstration only. No real funds are transferred.
      </p>
    </main>
  );
}
