
import { useCallback, useEffect, useRef, useState } from 'react';

const API_URL = (
  import.meta.env.VITE_API_URL || '/api'
).replace(/\/$/, '');

function decodeBase64Url(value) {
  const base64 = value
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    '='
  );

  const binary = atob(padded);
  const bytes = Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );

  return new TextDecoder().decode(bytes);
}

function formatNaira(amountKobo) {
  if (!Number.isFinite(Number(amountKobo))) return '—';

  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 2,
  }).format(Number(amountKobo) / 100);
}

export default function GuestPayment({ transactionId }) {
  const [status, setStatus] = useState('processing');
  const [message, setMessage] = useState(
    'Verifying transaction details...'
  );
  const [transaction, setTransaction] = useState(null);

  const requestRef = useRef(null);
  const mountedRef = useRef(false);
  const pollingRef = useRef(false);

  const waitForPaystackSettlement = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;

    try {
      for (let attempt = 0; attempt < 24; attempt += 1) {
        if (!mountedRef.current) return;
        await new Promise((resolve) => setTimeout(resolve, 5000));

        const response = await fetch(
          `${API_URL}/offline-transfers/status/${encodeURIComponent(transactionId)}`
        );
        if (response.status === 404) continue;
        if (!response.ok) {
          const failure = await response.json().catch(() => ({}));
          throw new Error(failure.message || 'Could not verify Paystack transfer status.');
        }

        const result = await response.json();
        if (!result.success) continue;

        if (result.status === 'success') {
          setTransaction((current) =>
            current ? { ...current, ...result } : current
          );
          setStatus('success');
          setMessage('Paystack confirmed the transfer and the wallet debit is complete.');
          return;
        }

        if (['failed', 'reversed'].includes(result.status)) {
          setStatus('error');
          setMessage(`Paystack transfer ${result.status}. Any wallet amount reserved for this payout has been released.`);
          return;
        }
      }

      if (mountedRef.current) {
        setMessage('Paystack is still processing this transfer. The wallet amount is reserved while its status is checked.');
      }
    } finally {
      pollingRef.current = false;
    }
  }, [transactionId]);

  const processPayment = useCallback(async (forceRetry = false) => {
    if (requestRef.current && !forceRetry) {
      return requestRef.current;
    }

    if (forceRetry) {
      requestRef.current = null;
    }

    const request = (async () => {
      let timeoutId;

      try {
        setStatus('processing');
        setMessage('Verifying transaction details...');
        setTransaction(null);

        const params = new URLSearchParams(
          window.location.search
        );

        const encodedPayload = params.get('payload');
        const signature = params.get('signature');

        if (!transactionId || !encodedPayload || !signature) {
          throw new Error(
            'Payment link is incomplete or invalid.'
          );
        }

        const payloadString = decodeBase64Url(encodedPayload);
        const payload = JSON.parse(payloadString);

        if (payload.transactionId !== transactionId) {
          throw new Error(
            'Transaction ID does not match the signed payload.'
          );
        }

        if (!payload.keyId || !payload.deviceId) {
          throw new Error(
            'Offline authorization details are missing.'
          );
        }

        if (!/^[0-9a-f]{128}$/i.test(signature)) {
          throw new Error('Invalid transaction signature.');
        }

        if (
          !Number.isSafeInteger(payload.amountKobo) ||
          payload.amountKobo <= 0
        ) {
          throw new Error('Invalid transaction amount.');
        }

        setMessage('Submitting transaction for verification...');

        const controller = new AbortController();

        timeoutId = setTimeout(() => {
          controller.abort();
        }, 30000);

        const response = await fetch(
          `${API_URL}/offline-transfers/process`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              transactionId,
              payload: payloadString,
              signature,
            }),
            signal: controller.signal,
          }
        );

        clearTimeout(timeoutId);

        let result;

        try {
          result = await response.json();
        } catch {
          throw new Error(
            `Server returned an invalid response (${response.status}).`
          );
        }

        if (!response.ok || !result.success) {
          throw new Error(
            result.message ||
            `Transaction processing failed (${response.status}).`
          );
        }

        const details =
          result.transaction || result.data || {};

        const completedTransaction = {
          transactionId,
          amountKobo:
            details.amountKobo ??
            details.amount_kobo ??
            payload.amountKobo,
          recipientName:
            details.recipientName ??
            details.recipient_name ??
            payload.accountName,
          recipientBank:
            details.recipientBank ??
            details.recipient_bank ??
            payload.bankName,
          status: details.paystackStatus || details.status || result.status || 'pending',
          transferFeeKobo: details.transferFeeKobo,
          stampDutyKobo: details.stampDutyKobo,
          totalFeeKobo: details.totalFeeKobo,
          totalDebitKobo: details.totalDebitKobo,
          reference:
            details.reference ||
            details.transaction_id ||
            transactionId,
          duplicate: details.duplicate === true ||
            result.duplicate === true,
        };

        if (mountedRef.current) {
          setTransaction(completedTransaction);
          if (completedTransaction.status === 'success') {
            setStatus('success');
            setMessage('Paystack confirmed the transfer and the wallet debit is complete.');
          } else if (['failed', 'reversed'].includes(completedTransaction.status)) {
            setStatus('error');
            setMessage(`Paystack transfer ${completedTransaction.status}. Any wallet amount reserved for this payout has been released.`);
          } else {
            setStatus('processing');
            setMessage(result.message || 'Transfer submitted. Waiting for Paystack to confirm success...');
            waitForPaystackSettlement().catch(() => {
              if (mountedRef.current) {
                setStatus('error');
                setMessage('Could not confirm Paystack status. The wallet amount remains reserved; check status again before retrying.');
              }
            });
          }
        }

        return result;
      } catch (error) {
        const errorMessage =
          error.name === 'AbortError'
            ? 'The server did not respond within 30 seconds. Please retry.'
            : error.message || 'Unable to process this transaction.';

        if (mountedRef.current) {
          setStatus('error');
          setMessage(errorMessage);
        }

        throw error;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    })();

    requestRef.current = request;

    try {
      return await request;
    } catch (error) {
      if (requestRef.current === request) {
        requestRef.current = null;
      }
      throw error;
    }
  }, [transactionId, waitForPaystackSettlement]);

  useEffect(() => {
    mountedRef.current = true;

    processPayment().catch(() => {
      // Error is displayed by processPayment.
    });

    return () => {
      mountedRef.current = false;
    };
  }, [processPayment]);

  const handleRetry = () => {
    processPayment(true).catch(() => {
      // Error is displayed by processPayment.
    });
  };

  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center p-5">
      <section className="bg-white w-full max-w-md rounded-2xl shadow-lg p-7">

        <div className="text-center mb-7">
          <h1 className="text-2xl font-bold text-gray-900">
            OfflinePay
          </h1>

          <p className="text-sm text-gray-500 mt-2">
            Secure offline transaction verification
          </p>
        </div>

        {status === 'processing' && (
          <div className="text-center py-8">
            <div className="w-12 h-12 border-4 border-gray-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-5" />

            <h2 className="text-lg font-semibold text-gray-900">
              Processing transaction
            </h2>

            <p className="text-sm text-gray-500 mt-3">
              {message}
            </p>

            <p className="text-xs text-gray-400 mt-5 break-all">
              Reference: {transactionId}
            </p>
            {transaction && (
              <button
                type="button"
                onClick={() => waitForPaystackSettlement().catch(() => {})}
                className="mt-5 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Check transfer status
              </button>
            )}
          </div>
        )}

        {status === 'success' && transaction && (
          <div className="py-5">
            <div className="w-14 h-14 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-2xl mx-auto mb-5">
              ✓
            </div>

            <h2 className="text-xl font-bold text-center text-gray-900">
              Transfer successful
            </h2>

            <p className="text-sm text-center text-gray-500 mt-2">
              {message}
            </p>

            <div className="bg-gray-50 rounded-xl p-5 mt-6 space-y-4">
              <div>
                <p className="text-xs text-gray-500">
                  Transaction amount
                </p>
                <p className="text-2xl font-bold text-gray-900">
                  {formatNaira(transaction.amountKobo)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">
                  Recipient
                </p>
                <p className="font-semibold text-gray-900">
                  {transaction.recipientName || 'Not provided'}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Paystack transfer fee</p>
                <p className="font-semibold text-gray-900">
                  {formatNaira(transaction.transferFeeKobo || 0)}
                </p>
              </div>

              {transaction.stampDutyKobo > 0 && (
                <div>
                  <p className="text-xs text-gray-500">Stamp duty</p>
                  <p className="font-semibold text-gray-900">
                    {formatNaira(transaction.stampDutyKobo)}
                  </p>
                </div>
              )}

              <div>
                <p className="text-xs text-gray-500">Total wallet debit</p>
                <p className="text-lg font-bold text-gray-900">
                  {formatNaira(transaction.totalDebitKobo ?? transaction.amountKobo)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">
                  Bank
                </p>
                <p className="font-semibold text-gray-900">
                  {transaction.recipientBank || 'Not provided'}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">
                  Reference
                </p>
                <p className="text-sm font-medium break-all">
                  {transaction.reference}
                </p>
              </div>

              <div>
                <p className="text-xs text-gray-500">
                  Status
                </p>
                <p className="font-semibold text-green-700">
                  {transaction.status}
                </p>
              </div>
            </div>

            <p className="text-xs text-gray-500 text-center mt-5">
              Paystack confirmed the transfer, and the wallet debit has been recorded.
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="text-center py-7">
            <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center text-2xl mx-auto mb-5">
              !
            </div>

            <h2 className="text-lg font-bold text-gray-900">
              Processing failed
            </h2>

            <p className="text-sm text-red-600 mt-3 break-words">
              {message}
            </p>

            <button
              onClick={() => transaction
                ? waitForPaystackSettlement().catch(() => {})
                : handleRetry()}
              className="mt-6 w-full rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold py-3"
            >
              {transaction ? 'Check transfer status' : 'Retry verification'}
            </button>
          </div>
        )}

        <div className="border-t border-gray-100 mt-7 pt-5">
          <p className="text-xs text-center text-gray-400">
            OfflinePay · Transaction reference: {transactionId}
          </p>
        </div>

      </section>
    </main>
  );
}
