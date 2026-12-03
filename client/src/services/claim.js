
const API_URL = import.meta.env.VITE_API_URL || '/api';

export async function getClaimWallet(accessToken) {
  const response = await fetch(`${API_URL}/wallet`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    }
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Could not retrieve wallet.');
  }

  return result.wallet;
}

export async function claimPayment(accessToken, transactionId) {
  const response = await fetch(
    `${API_URL}/wallet/transactions/claim`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ transactionId })
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Payment claim failed.');
  }

  return result;
}
