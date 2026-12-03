import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, RefreshCw, Wallet as WalletIcon, Wifi, WifiOff } from 'lucide-react';

import {
  getWallet,
  getWalletFundingHistory,
  initializeTestFunding,
  verifyTestFunding,
} from '../services/api';
import { logoutUser } from '../services/auth';
import Transfers from './Transfers';
import DeviceRegistration from '../components/common/DeviceRegistration';

const NAV_ITEMS = [
  { id: 'wallet', label: 'Wallet' },
  { id: 'transfers', label: 'Transfers' },
];

export default function Dashboard({ user, accessToken }) {
  const [wallet, setWallet] = useState(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState('');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [fundingAmount, setFundingAmount] = useState('1000');
  const [fundingLoading, setFundingLoading] = useState(false);
  const [testError, setTestError] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [activePage, setActivePage] = useState('wallet');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const loadedToken = useRef('');
  const handledReference = useRef('');

  async function refreshWallet() {
    setWalletError('');
    setWalletLoading(true);

    try {
      setWallet(await getWallet(accessToken));
    } catch (error) {
      setWalletError(error.message || 'Could not load wallet balance.');
    } finally {
      setWalletLoading(false);
    }
  }

  async function refreshFundingHistory() {
    setHistoryLoading(true);

    try {
      setHistory(await getWalletFundingHistory(accessToken));
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => {
    const updateNetworkStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
    };
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    if (loadedToken.current === accessToken) return;
    loadedToken.current = accessToken;
    refreshWallet();
    refreshFundingHistory();
    // These requests are intentionally independent so the dashboard shell
    // and each section can render without waiting for the server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;

    const reference = new URLSearchParams(window.location.search).get('reference');
    if (!reference || !reference.startsWith('offlinepay_test_')) return;
    if (handledReference.current === reference) return;
    handledReference.current = reference;

    async function verifyFunding() {
      setFundingLoading(true);
      setTestError('');
      setTestMessage('Verifying Paystack payment…');

      try {
        await verifyTestFunding(accessToken, reference);
        await refreshWallet();
        await refreshFundingHistory();
        setTestMessage('Paystack confirmed payment and wallet balance updated.');
      } catch (error) {
        setTestError(error.message || 'Test payment verification failed.');
        setTestMessage('');
      } finally {
        setFundingLoading(false);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    verifyFunding();
    // refreshFundingHistory is stable for this mounted session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  async function handleTestFunding(event) {
    event.preventDefault();
    setTestError('');
    setTestMessage('');

    const nairaAmount = Number(fundingAmount);
    if (!Number.isInteger(nairaAmount) || nairaAmount < 1 || nairaAmount > 50000) {
      setTestError('Enter a whole amount between ₦1 and ₦50,000.');
      return;
    }

    setFundingLoading(true);
    try {
      const payment = await initializeTestFunding(accessToken, nairaAmount * 100);
      if (!payment.authorizationUrl) throw new Error('Paystack did not return a checkout URL.');
      window.location.assign(payment.authorizationUrl);
    } catch (error) {
      setTestError(error.message || 'Could not initialize test checkout.');
      setFundingLoading(false);
    }
  }

  function formatNaira(amountKobo) {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      minimumFractionDigits: 2,
    }).format(amountKobo / 100);
  }

  const walletBalance = wallet?.balance_kobo;

  return (
    <main className="min-h-screen bg-sky-50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-sm">
              <WalletIcon size={19} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">OfflinePay</h1>
              <p className="text-xs text-slate-500">Offline-first wallet</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
              {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <button onClick={logoutUser} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-950">
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-6 sm:pt-10">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm text-slate-500">Your workspace</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {activePage === 'wallet' ? 'Wallet overview' : 'Offline transfers'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{user?.email}</p>
          </div>
          <nav aria-label="Main navigation" className="inline-flex w-fit rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                aria-current={activePage === item.id ? 'page' : undefined}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${activePage === item.id ? 'bg-sky-600 text-white shadow-sm hover:bg-sky-700' : 'text-slate-500 hover:text-slate-950'}`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        {activePage === 'transfers' ? (
          <Transfers user={user} accessToken={accessToken} />
        ) : (
          <div className="space-y-6">
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-500 to-sky-700 p-6 text-white shadow-xl shadow-sky-900/15 sm:p-8">
              <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-white/15 blur-3xl" />
              <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-slate-300">Wallet balance</p>
                  <p className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
                    {walletLoading && walletBalance == null
                      ? '—'
                      : walletBalance == null
                        ? 'Unavailable offline'
                        : formatNaira(walletBalance)}
                  </p>
                  <p className="mt-3 text-sm text-slate-400">
                    {walletBalance == null
                      ? (walletError || 'Connect to load your latest balance.')
                      : `NGN · ${isOnline ? 'Synced with your wallet' : 'Last loaded before going offline'}`}
                  </p>
                </div>
                <button
                  onClick={refreshWallet}
                  disabled={!isOnline || walletLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw size={16} className={walletLoading ? 'animate-spin' : ''} />
                  {walletLoading ? 'Refreshing' : 'Refresh balance'}
                </button>
              </div>
            </section>

            <DeviceRegistration accessToken={accessToken} />

            {!isOnline && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                You’re offline. The app and saved transfer tools remain available; wallet and test-payment data will update when you reconnect.
              </div>
            )}

            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                      <ArrowDownToLine size={18} />
                    </div>
                    <h3 className="font-bold">Wallet funding</h3>
                  </div>
                  <p className="mt-2 text-sm text-slate-500">Paystack checkout and verified funding history</p>
                </div>
              </div>

              <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div>
                  <p className="text-sm leading-6 text-slate-600">
                    Complete a Paystack checkout to fund your wallet. The balance updates after Paystack verifies the payment.
                  </p>
                  <form onSubmit={handleTestFunding} className="mt-5 space-y-3">
                    <label htmlFor="test-funding-amount" className="block text-sm font-semibold text-slate-700">Amount (NGN)</label>
                    <input
                      id="test-funding-amount"
                      type="number"
                      min="1"
                      max="50000"
                      step="1"
                      value={fundingAmount}
                      onChange={(event) => setFundingAmount(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100 sm:max-w-xs"
                      disabled={fundingLoading || !isOnline}
                    />
                    <button
                      type="submit"
                      disabled={fundingLoading || !isOnline}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ArrowUpRight size={16} />
                      {fundingLoading ? 'Processing…' : 'Continue to Paystack'}
                    </button>
                  </form>
                  {testMessage && <p role="status" className="mt-3 text-sm text-emerald-700">{testMessage}</p>}
                  {testError && <p role="alert" className="mt-3 text-sm text-rose-700">{testError}</p>}
                </div>

                <div className="rounded-2xl bg-slate-50 p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold">Funding history</h4>
                      <p className="mt-1 text-xs text-slate-500">Latest verified wallet credits</p>
                    </div>
                    <button
                      type="button"
                      onClick={refreshFundingHistory}
                      disabled={historyLoading || !isOnline}
                      aria-label="Refresh test funding history"
                      className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:text-slate-950 disabled:opacity-50"
                    >
                      <RefreshCw size={15} className={historyLoading ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  {historyLoading ? (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">Loading test history…</p>
                  ) : history.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
                      {isOnline ? 'No wallet funding yet.' : 'Funding history is unavailable offline.'}
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {history.map((transaction) => (
                        <div key={transaction.reference} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3">
                          <div className="min-w-0">
                            <p className="font-semibold">{formatNaira(transaction.amount_kobo)}</p>
                            <p className="mt-1 truncate text-xs text-slate-500">{transaction.reference}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{transaction.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
