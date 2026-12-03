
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

app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));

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
