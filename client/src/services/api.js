
const API_URL = import.meta.env.VITE_API_URL || '/api';

async function apiRequest(path, accessToken, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'API request failed');
  }

  return result;
}

export async function getWallet(accessToken) {
  const result = await apiRequest('/wallet', accessToken);
  return result.wallet;
}

export async function getTestWalletBalance(accessToken) {
  const result = await apiRequest('/wallet/test-balance', accessToken);
  return result.testWallet;
}

export async function initializeTestFunding(accessToken, amountKobo) {
  const result = await apiRequest(
    '/wallet/funding/initialize',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ amountKobo })
    }
  );

  return result;
}

export async function verifyTestFunding(accessToken, reference) {
  const result = await apiRequest(
    `/wallet/funding/verify/${encodeURIComponent(reference)}`,
    accessToken
  );

  return result;
}

export async function syncTransaction(accessToken, transaction) {
  const result = await apiRequest(
    '/wallet/transactions/sync',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        payload: transaction.payload,
        signature: transaction.signature
      })
    }
  );

  return result.transaction;
}

export async function cancelTransaction(accessToken, transactionId) {
  const result = await apiRequest(
    `/wallet/transactions/${transactionId}/cancel`,
    accessToken,
    { method: 'POST' }
  );

  return result.cancellation;
}
export async function getWalletFundingHistory(accessToken) {
  const response = await fetch(
    `${API_URL}/wallet/funding/history`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.message || 'Could not retrieve wallet funding history'
    );
  }

  return result.transactions;
}
