
import { useState } from 'react';
import QRCode from 'qrcode';
import { createOfflinePayment } from '../../services/offlinePayment';
import { getCurrentSession } from '../../services/auth';
import { syncPendingTransactions } from '../../services/transactionSync';
import { getPublicAppUrl } from '../../utils/publicAppUrl';

const API_URL = import.meta.env.VITE_API_URL;

export default function OfflinePayment() {
  const [paymentType, setPaymentType] = useState('internal_transfer');
  const [walletId, setWalletId] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [payment, setPayment] = useState(null);

  function formatNaira(kobo) {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 2
    }).format(kobo / 100);
  }

  async function handlePayment(event) {
    event.preventDefault();

    setError('');
    setPayment(null);

    const nairaAmount = Number(amount);

    if (
      !Number.isFinite(nairaAmount) ||
      nairaAmount <= 0 ||
      Math.round(nairaAmount * 100) !== nairaAmount * 100
    ) {
      setError('Enter a valid amount with up to two decimal places.');
      return;
    }

    if (
      paymentType === 'external_payout' &&
      !/^\d{10}$/.test(accountNumber)
    ) {
      setError('Enter a valid 10-digit account number.');
      return;
    }

    setLoading(true);

    try {
      if (paymentType === 'external_payout' && !navigator.onLine) {
        throw new Error(
          'An internet connection is required to generate a bank payment QR.'
        );
      }

      const destination =
        paymentType === 'internal_transfer'
          ? { walletId }
          : { bankName, accountNumber };

      // Create and save the signed local payment instruction.
      const result = await createOfflinePayment(
        paymentType,
        destination,
        Math.round(nairaAmount * 100),
        description
      );
      console.log('Selected payment type:', paymentType);
console.log('Created payload payment type:', result.payload.paymentType);
console.log('Transaction ID:', result.transactionId);

      let qrData;

      if (paymentType === 'internal_transfer') {
        // Internal transfers retain their signed JSON QR format.
        qrData = JSON.stringify({
          payload: result.payload,
          signature: result.signature
        });
      } else {
        // Get the authenticated session.
        const sessionResult = await getCurrentSession();

        const session =
          sessionResult?.data?.session ??
          sessionResult?.session ??
          sessionResult;

        const accessToken = session?.access_token;

        if (!accessToken) {
          throw new Error('Your session has expired. Please log in again.');
        }

        // Synchronize the locally saved transaction first.
        const syncResults = await syncPendingTransactions(accessToken);

        const syncResult = syncResults.find(
          item => item.id === result.transactionId
        );

        if (!syncResult?.success) {
          throw new Error(
            syncResult?.error ||
            'Could not synchronize the bank payment instruction.'
          );
        }

        // Request a guest claim token for the synchronized transaction.
        const response = await fetch(
          `${API_URL}/wallet/transactions/${result.transactionId}/guest-token`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            }
          }
        );

        const tokenResult = await response.json();

        if (!response.ok) {
          throw new Error(
            tokenResult.message || 'Could not generate guest payment token.'
          );
        }

        if (!tokenResult.token) {
          throw new Error('The server did not return a guest payment token.');
        }

        // Bank-payment QR uses the same URL format as Transfers.jsx.
        qrData =
          `${getPublicAppUrl()}/pay/${result.transactionId}` +
          `?token=${encodeURIComponent(tokenResult.token)}`;
      }

      const qrCode = await QRCode.toDataURL(qrData, {
        errorCorrectionLevel: 'M',
        width: 320,
        margin: 2
      });

      setPayment({
        ...result,
        qrCode,
        amountKobo: Math.round(nairaAmount * 100),
        paymentType
      });

      setAmount('');
      setDescription('');
    } catch (err) {
      setError(err.message || 'Could not create payment.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 bg-white border border-slate-200 rounded-xl p-6">
      <h3 className="font-semibold text-slate-900">
        Make a payment
      </h3>

      <p className="text-sm text-slate-500 mt-2">
        Choose where you want to send money.
      </p>

      <div className="grid grid-cols-2 gap-3 mt-5">
        <button
          type="button"
          onClick={() => {
            setPaymentType('internal_transfer');
            setError('');
            setPayment(null);
          }}
          className={`p-4 rounded-xl border text-sm font-medium ${
            paymentType === 'internal_transfer'
              ? 'border-sky-600 bg-sky-600 text-white'
              : 'border-slate-200 text-slate-600'
          }`}
        >
          OfflinePay transfer
          <span className="block text-xs font-normal mt-1">
            Send to another user
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPaymentType('external_payout');
            setError('');
            setPayment(null);
          }}
          className={`p-4 rounded-xl border text-sm font-medium ${
            paymentType === 'external_payout'
              ? 'border-sky-600 bg-sky-600 text-white'
              : 'border-slate-200 text-slate-600'
          }`}
        >
          Bank transfer
          <span className="block text-xs font-normal mt-1">
            Send to another bank
          </span>
        </button>
      </div>

      <form onSubmit={handlePayment} className="mt-6 space-y-4">
        {paymentType === 'internal_transfer' ? (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Recipient OfflinePay wallet ID
            </label>

            <input
              type="text"
              value={walletId}
              onChange={event => setWalletId(event.target.value)}
              placeholder="Enter recipient wallet ID"
              className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
              required
            />
          </div>
        ) : (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Recipient bank
              </label>

              <input
                type="text"
                value={bankName}
                onChange={event => setBankName(event.target.value)}
                placeholder="e.g. Access Bank"
                className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Account number
              </label>

              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={event =>
                  setAccountNumber(
                    event.target.value.replace(/\D/g, '').slice(0, 10)
                  )
                }
                placeholder="Enter 10-digit account number"
                className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
                required
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Amount (₦)
          </label>

          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={event => setAmount(event.target.value)}
            placeholder="e.g. 2500"
            className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Description <span className="text-slate-400">(Optional)</span>
          </label>

          <textarea
            value={description}
            onChange={event => setDescription(event.target.value)}
            placeholder="What is this payment for?"
            maxLength={200}
            rows={3}
            className="w-full border border-slate-300 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-sky-600 text-white px-5 py-3 rounded-lg text-sm font-semibold transition hover:bg-sky-700 disabled:opacity-50"
        >
          {loading ? 'Generating payment...' : 'Generate payment QR'}
        </button>
      </form>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg mt-4">
          {error}
        </p>
      )}

      {payment && (
        <div className="mt-6 border-t border-slate-200 pt-6">
          <h4 className="font-semibold text-slate-900">
            Payment instruction generated
          </h4>

          <div className="flex justify-center mt-4">
            <img
              src={payment.qrCode}
              alt={
                payment.paymentType === 'internal_transfer'
                  ? 'Signed internal payment QR code'
                  : 'Guest bank payment QR code'
              }
              className="w-64 h-64"
            />
          </div>

          <div className="mt-4 space-y-2 text-sm">
            <p>
              <span className="text-slate-500">Payment type:</span>{' '}
              <strong>
                {payment.paymentType === 'internal_transfer'
                  ? 'OfflinePay transfer'
                  : 'Bank transfer'}
              </strong>
            </p>

            <p>
              <span className="text-slate-500">Amount:</span>{' '}
              <strong>{formatNaira(payment.amountKobo)}</strong>
            </p>

            <p>
              <span className="text-slate-500">Remaining reservation:</span>{' '}
              <strong>{formatNaira(payment.remainingKobo)}</strong>
            </p>

            <p className="break-all">
              <span className="text-slate-500">Transaction ID:</span>{' '}
              {payment.transactionId}
            </p>
          </div>

          <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg mt-4">
            Demo only: this QR represents a pending payment instruction.
            It does not complete a bank transfer or move real funds.
            Bank-payment claims require online processing and settlement
            confirmation.
          </p>

          <button
            type="button"
            onClick={() => setPayment(null)}
            className="mt-4 text-sm text-slate-600 underline"
          >
            Close QR code
          </button>
        </div>
      )}
    </div>
  );
}
