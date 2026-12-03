
import { useEffect, useState } from 'react';
import { supabase } from './services/supabase';
import Auth from './pages/Auth';
import Dashboard from './pages/Dashboard';
import GuestPayment from './pages/GuestPayment';
import GuestReceive from './pages/GuestReceive';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function initializeAuth() {
      const { data, error } = await supabase.auth.getSession();

      if (mounted) {
        if (error) {
          console.error('Session error:', error.message);
        }

        setSession(data?.session ?? null);
        setLoading(false);
      }
    }

    initializeAuth();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setSession(session);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Existing public guest payment route
  const guestRoute = window.location.pathname.match(
    /^\/pay\/([0-9a-f-]{36})\/?$/i
  );

  if (guestRoute) {
    return <GuestPayment transactionId={guestRoute[1]} />;
  }

  // New public guest receive route
  const receiveRoute = window.location.pathname.match(
    /^\/guest\/receive\/([0-9a-f-]{36})\/?$/i
  );

  if (receiveRoute) {
    return <GuestReceive requestId={receiveRoute[1]} />;
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-sky-50 px-4">
        <section className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-600 text-lg font-bold text-white">
            O
          </div>
          <h1 className="mt-5 text-xl font-bold tracking-tight text-slate-950">OfflinePay</h1>
          <p className="mt-2 text-sm text-slate-500">Opening your saved app…</p>
          <div className="mx-auto mt-6 h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-sky-500" />
          </div>
        </section>
      </main>
    );
  }

  return session?.user ? (
    <Dashboard
      user={session.user}
      accessToken={session.access_token}
    />
  ) : (
    <Auth />
  );
}
