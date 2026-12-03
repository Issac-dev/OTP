
import { createHash } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import { verifyOfflinePayload } from './offlineSecretKeyService.js';
import {
  createPaystackTestTransfer,
  verifyPaystackTransfer,
} from './paystackTestTransferService.js';
import { calculateTransferFees } from './transferFees.js';
import { debitSuccessfulTransfer } from './walletSettlementService.js';

const PAYSTACK_BASE_URL =
  'https://api.paystack.co';

const MIN_AMOUNT_KOBO = 100;
const MAX_AMOUNT_KOBO = 5_000_000;

export async function getOfflineTransferStatus(transactionId) {
  const { data, error } = await supabase
    .from('test_offline_transfers')
    .select('sender_user_id, amount_kobo, paystack_status, paystack_reference')
    .eq('transaction_id', transactionId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('Transfer was not found.');

  const currentStatus = String(data.paystack_status || 'pending').toLowerCase();
  const fees = calculateTransferFees(Number(data.amount_kobo));
  if (['success', 'failed', 'reversed'].includes(currentStatus)) {
    return { status: currentStatus, ...fees };
  }

  // Webhooks are the primary settlement signal. Polling Paystack's verify API
  // is a fallback for a delayed or missed webhook, so the claim page can finish.
  const reference = data.paystack_reference || transactionId;
  const verified = await verifyPaystackTransfer(reference);
  const expectedAmount = Number(data.amount_kobo);

  if (
    !Number.isSafeInteger(verified.amountKobo) ||
    verified.amountKobo !== expectedAmount
  ) {
    throw new Error('Paystack transfer amount does not match this transaction.');
  }

  const verifiedStatus = String(verified.status || 'pending').toLowerCase();

  if (verifiedStatus === 'success') {
    await debitSuccessfulTransfer({
      userId: data.sender_user_id,
      reference: transactionId,
      amountKobo: expectedAmount,
    });
  }

  if (['success', 'failed', 'reversed'].includes(verifiedStatus)) {
    const { error: updateError } = await supabase
      .from('test_offline_transfers')
      .update({ paystack_status: verifiedStatus })
      .eq('transaction_id', transactionId);

    if (updateError) throw updateError;
  }

  return { status: verifiedStatus, ...fees };
}

function getPaystackHeaders() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();

  // if (!secretKey || !secretKey.startsWith('sk_test_')) {
  //   throw new Error(
  //     'Paystack test mode is not configured. An sk_test_ secret key is required.'
  //   );
  // }

  return {
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
  };
}

async function paystackGet(path) {
  const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
    method: 'GET',
    headers: getPaystackHeaders(),
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    throw new Error(
      result?.message || 'Paystack test API request failed.'
    );
  }

  return result;
}

export async function getNigerianBanks() {
  const result = await paystackGet(
    '/bank?currency=NGN&perPage=100'
  );

  return Array.isArray(result.data) ? result.data : [];
}

export async function resolveBankAccount(accountNumber, bankCode) {
  if (
    typeof accountNumber !== 'string' ||
    !/^\d{10}$/.test(accountNumber)
  ) {
    throw new Error('Account number must contain exactly 10 digits.');
  }

  if (
    typeof bankCode !== 'string' ||
    !bankCode.trim()
  ) {
    throw new Error('A valid bank code is required.');
  }

  const params = new URLSearchParams({
    account_number: accountNumber,
    bank_code: bankCode.trim(),
  });

  const result = await paystackGet(
    `/bank/resolve?${params.toString()}`
  );

  if (!result.data?.account_name) {
    throw new Error('The account could not be verified.');
  }

  return {
    accountNumber: result.data.account_number,
    accountName: result.data.account_name,
    bankId: result.data.bank_id ?? null,
  };
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid transaction payload.');
  }

  const {
    version,
    transactionId,
    senderId,
    deviceId,
    keyId,
    bankCode,
    bankName,
    accountNumber,
    amountKobo,
    currency,
    expiresAt,
  } = payload;

  if (version !== 1) {
    throw new Error('Unsupported transaction payload version.');
  }

  if (
    typeof transactionId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(transactionId)
  ) {
    throw new Error('Invalid transaction ID.');
  }

  if (
    typeof senderId !== 'string' ||
    typeof deviceId !== 'string' ||
    typeof keyId !== 'string' ||
    !deviceId.trim() ||
    !keyId.trim()
  ) {
    throw new Error('Missing sender or device authorization details.');
  }

  if (
    typeof bankCode !== 'string' ||
    !bankCode.trim() ||
    typeof bankName !== 'string' ||
    !bankName.trim()
  ) {
    throw new Error('Invalid recipient bank details.');
  }

  if (
    typeof accountNumber !== 'string' ||
    !/^\d{10}$/.test(accountNumber)
  ) {
    throw new Error('Invalid recipient account number.');
  }

  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < MIN_AMOUNT_KOBO ||
    amountKobo > MAX_AMOUNT_KOBO
  ) {
    throw new Error(
      'Transaction amount is outside the allowed test range.'
    );
  }

  if (currency !== 'NGN') {
    throw new Error('Only NGN transfers are supported.');
  }

  const expiryTime = Date.parse(expiresAt);

  if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
    throw new Error('This offline transaction has expired.');
  }
}

export async function processOfflineTransfer({
  payloadString,
  signature,
}) {
  if (
    typeof payloadString !== 'string' ||
    typeof signature !== 'string'
  ) {
    throw new Error('Signed transaction payload is required.');
  }

  let payload;

  try {
    payload = JSON.parse(payloadString);
  } catch {
    throw new Error('Transaction payload is not valid JSON.');
  }

  validatePayload(payload);

  // Verify the signature against the exact original payload string.
  const verification = await verifyOfflinePayload({
    keyId: payload.keyId,
    deviceId: payload.deviceId,
    payloadString,
    signature,
  });

  if (!verification?.senderUserId || !verification?.payloadHash) {
    throw new Error('Offline authorization could not be verified.');
  }

  if (verification.senderUserId !== payload.senderId) {
    throw new Error(
      'Sender identity does not match the registered key.'
    );
  }

  // Recalculate the hash from the exact signed bytes.
  const expectedHash = createHash('sha256')
    .update(payloadString, 'utf8')
    .digest('hex');

  if (expectedHash !== verification.payloadHash) {
    throw new Error('Transaction payload integrity check failed.');
  }

  // Verify the QR destination account.
  const resolvedAccount = await resolveBankAccount(
    payload.accountNumber,
    payload.bankCode
  );

  // Atomically consume the offline key and create the sandbox record.
  const { data, error } = await supabase.rpc(
    'consume_and_record_test_transfer',
    {
      p_transaction_id: payload.transactionId,
      p_sender_user_id: verification.senderUserId,
      p_device_id: payload.deviceId,
      p_key_id: payload.keyId,
      p_bank_code: payload.bankCode,
      p_bank_name: payload.bankName,
      p_account_number: payload.accountNumber,
      p_account_name: resolvedAccount.accountName,
      p_amount_kobo: payload.amountKobo,
      p_currency: payload.currency,
      p_payload_hash: verification.payloadHash,
    }
  );

  if (error) {
    throw new Error(
      error.message || 'Unable to record sandbox verification.'
    );
  }

  if (!data?.success || !data?.transaction_id) {
    throw new Error('Sandbox verification was not completed.');
  }

  // Initiate the Paystack transfer to the recipient selected in the signed QR.
  let paystackTest;

  try {
    paystackTest = await createPaystackTestTransfer({
      amountKobo: payload.amountKobo,
      reference: payload.transactionId,
      accountNumber: payload.accountNumber,
      bankCode: payload.bankCode,
      reason: `OfflinePay transfer ${payload.transactionId}`,
    });
  } catch (error) {
    await supabase
      .from('test_offline_transfers')
      .update({
        paystack_status: 'api_error',
        paystack_test_mode: false,
      })
      .eq('transaction_id', payload.transactionId);

    throw new Error(
      `Transfer authorization was recorded, but Paystack could not start the transfer: ${error.message}`
    );
  }

  // Only debit the sender's wallet after Paystack reports final success.
  // The database function is idempotent for this transaction reference.
  const transferFees = calculateTransferFees(payload.amountKobo);
  if (paystackTest.status === 'success') {
    try {
      await debitSuccessfulTransfer({
        userId: verification.senderUserId,
        reference: payload.transactionId,
        amountKobo: payload.amountKobo,
      });
    } catch (error) {
      throw new Error(
        `Paystack transfer succeeded, but wallet debit failed: ${error.message}`
      );
    }
  }

  // Store the Paystack test response separately from the main wallet.
  const { error: updateError } = await supabase
    .from('test_offline_transfers')
    .update({
      paystack_reference: paystackTest.reference,
      paystack_transfer_code: paystackTest.transferCode,
      paystack_recipient_code: paystackTest.recipientCode,
      paystack_status: paystackTest.status,
      paystack_domain: paystackTest.domain,
      paystack_test_mode: false,
    })
    .eq('transaction_id', payload.transactionId);

  if (updateError) {
    throw new Error(
      `Paystack transfer was initiated, but its result could not be saved: ${updateError.message}`
    );
  }

  return {
    success: true,
    transaction_id: data.transaction_id,
    transactionId: payload.transactionId,
    status: paystackTest.status,
    amountKobo: payload.amountKobo,
    ...transferFees,
    recipientName: resolvedAccount.accountName,
    recipientBank: payload.bankName,

    paystack: {
      mode: 'live',
      reference: paystackTest.reference,
      transferCode: paystackTest.transferCode,
      status: paystackTest.status,
      recipientName: paystackTest.recipientName,
      recipientAccount: paystackTest.recipientAccount,
      recipientBankCode: paystackTest.recipientBankCode,
    },

    message: paystackTest.status === 'success'
      ? 'Paystack confirmed the transfer. The wallet was debited.'
      : `Paystack transfer status: ${paystackTest.status}. The wallet will be debited when Paystack confirms success.`,
  };
}
