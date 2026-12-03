const PAYSTACK_BASE_URL = 'https://api.paystack.co';

function getTestSecretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key?.startsWith('sk_live_')) {
    throw new Error('Live Paystack requires an sk_live_ PAYSTACK_SECRET_KEY.');
  }
  return key;
}

async function paystackRequest(endpoint, body = null) {
  const response = await fetch(`${PAYSTACK_BASE_URL}${endpoint}`, {
    method: body ? 'POST' : 'GET',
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

export async function initializeTestPayment({
  email,
  userId,
  amountKobo,
  reference,
  callbackUrl,
  metadata = {}
}) {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < 100 ||
    amountKobo > 5000000
  ) {
    throw new Error('Invalid test payment amount');
  }

  if (!userId || !email || !reference) {
    throw new Error('Missing test payment details');
  }

  return paystackRequest('/transaction/initialize', {
    email,
    amount: amountKobo,
    currency: 'NGN',
    reference,
    callback_url: callbackUrl,
    metadata: {
      user_id: userId,
      environment: 'offlinepay_test',
      ...metadata
    }
  });
}

export async function verifyTestPayment(reference) {
  if (!reference || !reference.startsWith('offlinepay_test_')) {
    throw new Error('Invalid test payment reference');
  }

  return paystackRequest(
    `/transaction/verify/${encodeURIComponent(reference)}`
  );
}
