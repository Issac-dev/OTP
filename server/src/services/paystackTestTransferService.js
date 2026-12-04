
// const PAYSTACK_BASE_URL = 'https://api.paystack.co';

// const TEST_ACCOUNT_NUMBER = '1000000001';
// const TEST_BANK_CODE = '057';

// function getHeaders() {
//   const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();

//   // if (!secretKey || !secretKey.startsWith('sk_test_')) {
//   //   throw new Error(
//   //     'Paystack test mode requires an sk_test_ secret key.'
//   //   );
//   // }

//   return {
//     Authorization: `Bearer ${secretKey}`,
//     'Content-Type': 'application/json',
//   };
// }

// async function paystackRequest(path, options = {}) {
//   const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
//     ...options,
//     headers: {
//       ...getHeaders(),
//       ...(options.headers || {}),
//     },
//   });

//   const result = await response.json().catch(() => null);

//   if (!response.ok || !result?.status) {
//     throw new Error(
//       result?.message || `Paystack request failed (${response.status}).`
//     );
//   }

//   return result.data;
// }

// export async function createPaystackTestTransfer({
//   amountKobo,
//   reference,
//   reason = 'OfflinePay sandbox test',
// }) {
//   if (
//     !Number.isSafeInteger(amountKobo) ||
//     amountKobo < 100 ||
//     amountKobo > 5000000
//   ) {
//     throw new Error('Invalid Paystack test transfer amount.');
//   }

//   if (
//     typeof reference !== 'string' ||
//     !/^[0-9a-f-]{36}$/i.test(reference)
//   ) {
//     throw new Error('A valid transaction reference is required.');
//   }

//   // Resolve Paystack's fixed test recipient.
//   const account = await paystackRequest(
//     `/bank/resolve?account_number=${TEST_ACCOUNT_NUMBER}&bank_code=${TEST_BANK_CODE}`
//   );

//   if (account.account_number !== TEST_ACCOUNT_NUMBER) {
//     throw new Error('Paystack test recipient verification failed.');
//   }

//   // Create a test-mode transfer recipient.
//   const recipient = await paystackRequest('/transferrecipient', {
//     method: 'POST',
//     body: JSON.stringify({
//       type: 'nuban',
//       name: account.account_name,
//       account_number: TEST_ACCOUNT_NUMBER,
//       bank_code: TEST_BANK_CODE,
//       currency: 'NGN',
//     }),
//   });

//   if (!recipient.recipient_code) {
//     throw new Error('Paystack did not return a recipient code.');
//   }

//   // Initiate a sandbox transfer to the fixed test recipient.
//   const transfer = await paystackRequest('/transfer', {
//     method: 'POST',
//     body: JSON.stringify({
//       source: 'balance',
//       amount: amountKobo,
//       currency: 'NGN',
//       reference,
//       recipient: recipient.recipient_code,
//       reason,
//     }),
//   });

//   return {
//     mode: 'live',
//     reference: transfer.reference,
//     transferCode: transfer.transfer_code ?? null,
//     recipientCode: recipient.recipient_code,
//     recipientName: account.account_name,
//     recipientAccount: TEST_ACCOUNT_NUMBER,
//     recipientBankCode: TEST_BANK_CODE,
//     amountKobo: transfer.amount,
//     currency: transfer.currency,
//     status: transfer.status,
//     domain: transfer.domain ?? 'test',
//   };
// }


const PAYSTACK_BASE_URL = 'https://api.paystack.co';

function getHeaders() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();

  if (!secretKey || !secretKey.startsWith('sk_live_')) {
    throw new Error('Live mode requires an sk_live_ PAYSTACK_SECRET_KEY.');
  }

  return {
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
  };
}

async function paystackRequest(path, options = {}) {
  const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(20000),
    headers: {
      ...getHeaders(),
      ...(options.headers || {}),
    },
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    const error = new Error(
      result?.message || `Paystack request failed (${response.status}).`
    );
    error.paystackStatusCode = response.status;
    throw error;
  }

  return result.data;
}

/**
 * Step 1: initiate a LIVE transfer from your Paystack balance.
 * Moves real money. If OTP is enabled on your Paystack account the
 * returned status is 'otp' and you must call finalizePaystackTransfer().
 */
export async function createPaystackTestTransfer({
  amountKobo,
  reference,
  accountNumber,
  bankCode,
  reason = 'OfflinePay transfer',
}) {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < 100 ||
    amountKobo > 5000000
  ) {
    throw new Error('Invalid transfer amount.');
  }

  if (typeof reference !== 'string' || !/^[0-9a-f-]{36}$/i.test(reference)) {
    throw new Error('A valid transaction reference is required.');
  }

  if (!/^\d{10}$/.test(accountNumber ?? '')) {
    throw new Error('accountNumber must be a 10-digit NUBAN.');
  }

  if (!/^\d{3,6}$/.test(bankCode ?? '')) {
    throw new Error('A valid bankCode is required.');
  }

  // Verify the destination account and get the real account name.
  const account = await paystackRequest(
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`
  );

  const recipient = await paystackRequest('/transferrecipient', {
    method: 'POST',
    body: JSON.stringify({
      type: 'nuban',
      name: account.account_name,
      account_number: accountNumber,
      bank_code: bankCode,
      currency: 'NGN',
    }),
  });

  if (!recipient.recipient_code) {
    throw new Error('Paystack did not return a recipient code.');
  }

  const transfer = await paystackRequest('/transfer', {
    method: 'POST',
    body: JSON.stringify({
      source: 'balance',
      amount: amountKobo,
      currency: 'NGN',
      reference,
      recipient: recipient.recipient_code,
      reason,
    }),
  });

  return {
    mode: 'live',
    reference: transfer.reference,
    transferCode: transfer.transfer_code ?? null,
    recipientCode: recipient.recipient_code,
    recipientName: account.account_name,
    recipientAccount: accountNumber,
    recipientBankCode: bankCode,
    amountKobo: transfer.amount,
    currency: transfer.currency,
    status: transfer.status, // 'otp' | 'pending' | 'success' ...
    requiresOtp: transfer.status === 'otp',
  };
}

/**
 * Step 2: finalize, only needed when status === 'otp'.
 * The OTP is sent to the phone on your Paystack account.
 */
export async function finalizePaystackTransfer({ transferCode, otp }) {
  if (typeof transferCode !== 'string' || !transferCode.startsWith('TRF_')) {
    throw new Error('A valid transfer_code (TRF_...) is required.');
  }

  if (!/^\d{4,8}$/.test(otp ?? '')) {
    throw new Error('A valid OTP is required.');
  }

  const data = await paystackRequest('/transfer/finalize_transfer', {
    method: 'POST',
    body: JSON.stringify({ transfer_code: transferCode, otp }),
  });

  return {
    reference: data.reference,
    transferCode: data.transfer_code,
    amountKobo: data.amount,
    status: data.status,
  };
}

/** Final status should come from the transfer.success / transfer.failed webhook; this is a fallback poll. */
export async function verifyPaystackTransfer(reference) {
  const data = await paystackRequest(
    `/transfer/verify/${encodeURIComponent(reference)}`
  );
  return { reference: data.reference, status: data.status, amountKobo: data.amount };
}
