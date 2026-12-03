
import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

import { getCurrentSession } from '../../services/auth';
import { getDevicePublicKey } from '../../services/device';
import { verifyPayload } from '../../modules/crypto/cryptoEngine';
import {
  getClaimWallet,
  claimPayment
} from '../../services/claim';

export default function PaymentScanner() {
  const processingRef = useRef(false);
  const paymentRef = useRef(null);
  const scannerRef = useRef(null);

  const [status, setStatus] = useState('Ready to scan');
  const [error, setError] = useState('');
  const [payment, setPayment] = useState(null);
  const [verified, setVerified] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(false);

  useEffect(() => {
    const scanner = new Html5Qrcode('offlinepay-qr-reader');
    scannerRef.current = scanner;

    let active = true;

    async function handleScan(decodedText) {
      if (processingRef.current || paymentRef.current) return;

      processingRef.current = true;
      setError('');
      setStatus('Checking payment QR...');

      try {
        const envelope = JSON.parse(decodedText);

        if (!envelope.payload || !envelope.signature) {
          throw new Error('Invalid payment QR format.');
        }

        const payload = envelope.payload;

        if (
          !payload.transactionId ||
          !payload.senderDeviceId ||
          !payload.reservationId ||
          !payload.recipientWalletId ||
          !Number.isInteger(payload.amountKobo) ||
          payload.amountKobo <= 0 ||
          payload.currency !== 'NGN' ||
          payload.paymentType !== 'internal_transfer'
        ) {
          throw new Error('Invalid internal payment details.');
        }

        const sessionResult = await getCurrentSession();

        const session =
          sessionResult?.data?.session ??
          sessionResult?.session ??
          sessionResult;

        const accessToken = session?.access_token;

        if (!accessToken) {
          throw new Error('Please log in before scanning a payment.');
        }

        setStatus('Checking your recipient wallet...');

        const wallet = await getClaimWallet(accessToken);

        if (wallet.id !== payload.recipientWalletId) {
          throw new Error(
            'This payment is addressed to a different wallet.'
          );
        }

        setStatus('Retrieving sender verification key...');

        const device = await getDevicePublicKey(
          accessToken,
          payload.senderDeviceId
        );

        setStatus('Verifying payment signature...');

        const isValid = await verifyPayload(
          JSON.stringify(payload),
          envelope.signature,
          device.publicKey
        );

        if (!isValid) {
          throw new Error('Payment signature is invalid.');
        }

        if (!active) return;

        paymentRef.current = payload;
        setPayment(payload);
        setVerified(true);
        setStatus('Payment verified. Awaiting your confirmation.');
      } catch (err) {
        if (!active) return;

        setError(
          err.message || 'Could not verify payment QR.'
        );
        setStatus('Verification failed');
      } finally {
        processingRef.current = false;
      }
    }

    async function startScanner() {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 }
          },
          handleScan,
          () => {}
        );
      } catch (err) {
        if (active) {
          setError(
            'Camera could not start. Check browser camera permissions.'
          );
          setStatus('Scanner unavailable');
        }
      }
    }

    startScanner();

    return () => {
      active = false;

      if (scanner.isScanning) {
        scanner.stop().catch(() => {});
      }
    };
  }, []);

  async function handleClaim() {
    if (!payment || !verified || claiming || claimed) return;

    setClaiming(true);
    setError('');
    setStatus('Submitting payment claim...');

    try {
      const sessionResult = await getCurrentSession();

      const session =
        sessionResult?.data?.session ??
        sessionResult?.session ??
        sessionResult;

      const accessToken = session?.access_token;

      if (!accessToken) {
        throw new Error('Your session has expired. Please log in again.');
      }

      const result = await claimPayment(
        accessToken,
        payment.transactionId
      );

      setClaimed(true);
      setStatus(
        result.duplicate
          ? 'Payment was already claimed.'
          : 'Payment successfully received.'
      );
    } catch (err) {
      setError(err.message || 'Could not claim payment.');
      setStatus('Claim unsuccessful');
    } finally {
      setClaiming(false);
    }
  }

  function resetScanner() {
    paymentRef.current = null;
    setPayment(null);
    setVerified(false);
    setClaimed(false);
    setError('');
    setStatus('Ready to scan');
  }

  return (
    <section className="w-full max-w-md mx-auto space-y-4">
      <h2 className="text-xl font-semibold">
        Scan Payment QR
      </h2>

      {!payment && (
        <div
          id="offlinepay-qr-reader"
          className="w-full overflow-hidden rounded-xl"
        />
      )}

      <p className="text-sm text-gray-600">{status}</p>

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {verified && payment && (
        <div className="rounded-lg border border-slate-200 p-4 space-y-3">
          <p className="font-semibold text-green-700">
            Payment signature verified
          </p>

          <div>
            <p className="text-sm text-gray-500">Amount</p>
            <p className="text-2xl font-bold">
              ₦{(payment.amountKobo / 100).toLocaleString('en-NG', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
            </p>
          </div>

          <div>
            <p className="text-sm text-gray-500">Transaction ID</p>
            <p className="text-xs break-all">
              {payment.transactionId}
            </p>
          </div>

          {claimed ? (
            <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              Payment claim confirmed by the server.
            </div>
          ) : (
            <>
              <p className="text-xs text-gray-500">
                Review the amount before accepting. The server will
                check the transaction and update both wallet balances.
              </p>

              <button
                type="button"
                onClick={handleClaim}
                disabled={claiming}
                className="w-full rounded-lg bg-green-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
              >
                {claiming ? 'Accepting Payment...' : 'Accept Payment'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={resetScanner}
            disabled={claiming}
            className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Scan Another Payment
          </button>
        </div>
      )}
    </section>
  );
}
