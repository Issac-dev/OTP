
import crypto from 'node:crypto';

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

function getTestSecretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key?.startsWith('sk_live_')) {
    throw new Error('Live Paystack requires an sk_live_ PAYSTACK_SECRET_KEY.');
  }
  return key;
}

async function paystackRequest(endpoint, method = 'GET', body = null) {
  const response = await fetch(`${PAYSTACK_BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${getTestSecretKey()}`,
      'Content-Type': 'application/json'
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000)
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    throw new Error(result?.message || `Paystack request failed (${response.status}).`);
  }

  return result.data;
}

// Get Nigerian banks and their current Paystack bank codes.
export async function getNigerianBanks() {
  const data = await paystackRequest(
    '/bank?currency=NGN&perPage=100'
  );

  return data.map(bank => ({
    name: bank.name,
    code: String(bank.code),
    slug: bank.slug,
    active: bank.active
  }));
}

// Resolve a Nigerian account number.
export async function resolveNigerianAccount({
  accountNumber,
  bankCode
}) {
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error('Enter a valid 10-digit Nigerian account number.');
  }

  if (!bankCode) {
    throw new Error('Select a valid bank.');
  }

  const params = new URLSearchParams({
    account_number: accountNumber,
    bank_code: bankCode
  });

  return paystackRequest(`/bank/resolve?${params.toString()}`);
}

// Create a Paystack test transfer recipient.
export async function createTestTransferRecipient({
  accountNumber,
  bankCode,
  accountName
}) {
  if (!accountNumber || !bankCode) {
    throw new Error('Complete recipient bank details are required.');
  }

  return paystackRequest('/transferrecipient', 'POST', {
    type: 'nuban',
    name:
      (typeof accountName === 'string' && accountName.trim()) ||
      'OfflinePay recipient',
    account_number: accountNumber,
    bank_code: bankCode,
    currency: 'NGN'
  });
}

// Initiate a sandbox transfer.
export async function initiateTestBankTransfer({
  recipientCode,
  amountKobo,
  reference,
  reason = 'OfflinePay test transfer'
}) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 100) {
    throw new Error('Invalid transfer amount.');
  }

  if (!recipientCode || !reference) {
    throw new Error('Recipient and transfer reference are required.');
  }

  return paystackRequest('/transfer', 'POST', {
    source: 'balance',
    amount: amountKobo,
    currency: 'NGN',
    reference,
    recipient: recipientCode,
    reason
  });
}

// Verify the resulting sandbox transfer.
export async function verifyTestBankTransfer(reference) {
  if (!reference) {
    throw new Error('Transfer reference is required.');
  }

  return paystackRequest(
    `/transfer/verify/${encodeURIComponent(reference)}`
  );
}

// Generate a unique test transfer reference.
export function generateTestTransferReference() {
  return `offlinepay_test_${crypto.randomUUID()}`;
}
