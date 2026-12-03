
import walletRoutes from './routes/walletRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import guestPaymentRoutes from './routes/guestPaymentRoutes.js';
import guestReceiveRoutes from './routes/guestReceiveRoutes.js';
import offlineTransferRoutes from './routes/offlineTransferRoutes.js';
import offlineSecretKeyRoutes from './routes/offlineSecretKeyRoutes.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { supabase } from './config/supabase.js';
import { handlePaystackWebhook } from './controllers/paystackWebhookController.js';
import 'dotenv/config';

const app = express();

const PORT = process.env.PORT || 5000;

// Middleware
app.use(helmet());

app.use((req, res, next) => {
  const configuredOrigins = [
    process.env.CLIENT_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//i, '')}` : null,
    process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173'
  ].filter(Boolean).map((value) => {
    try {
      const url = new URL(value);
      const local = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(url.hostname);
      if (process.env.NODE_ENV === 'production' && (local || url.protocol !== 'https:')) return null;
      return url.origin;
    } catch { return null; }
  }).filter(Boolean);

  const protocol = req.get('x-forwarded-proto')?.split(',')[0] || req.protocol;
  const requestOrigin = `${protocol}://${req.get('host')}`;
  const corsMiddleware = cors({
    origin: (origin, callback) => {
      if (!origin || configuredOrigins.includes(origin) || origin === requestOrigin) {
        return callback(null, true);
      }
      return callback(new Error('Origin is not allowed by CORS.'));
    },
    credentials: true
  });

  corsMiddleware(req, res, next);
});

app.use(express.json({
  verify: (req, res, buffer) => {
    req.rawBody = Buffer.from(buffer);
  }
}));
app.post('/api/paystack/webhook', handlePaystackWebhook);
app.use('/api/wallet', walletRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/guest/payments', guestPaymentRoutes);
app.use('/api/guest/receive', guestReceiveRoutes);
app.use('/api/offline-transfers', offlineTransferRoutes);
app.use('/api/offline-keys', offlineSecretKeyRoutes);

// Basic health check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Offline Wallet API is running'
  });
});

// Supabase connection test
app.get('/api/health/database', async (req, res) => {
  try {
    const { error } = await supabase
      .from('wallets')
      .select('id')
      .limit(1);

    if (error) {
      throw error;
    }

    res.status(200).json({
      success: true,
      message: 'Supabase database connected successfully'
    });

  } catch (error) {
    console.error('Database connection error:', error.message);

    res.status(500).json({
      success: false,
      message: 'Database connection failed'
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Offline Wallet API running on port ${PORT}`);
});
