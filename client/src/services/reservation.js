
const API_URL = import.meta.env.VITE_API_URL || '/api';

export async function createOfflineReservation(
  accessToken,
  deviceId,
  amountKobo
) {
  const response = await fetch(`${API_URL}/wallet/reservations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({
      deviceId,
      amountKobo
    })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Could not reserve offline funds');
  }

  return result.reservation;
}
