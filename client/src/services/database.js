
import Dexie from 'dexie';

export const db = new Dexie('OfflineWalletDB');

db.version(1).stores({
  deviceKeys: 'id, deviceId'
});

db.version(2).stores({
  deviceKeys: 'id, deviceId',
  reservations: 'id, deviceId, status, expiresAt',
  offlineTransactions: 'id, reservationId, status, createdAt'
});

export async function saveDeviceKey(record) {
  await db.deviceKeys.put({
    id: 'current',
    ...record
  });
}

export async function getDeviceKey() {
  return await db.deviceKeys.get('current');
}

export async function deleteDeviceKey() {
  await db.deviceKeys.delete('current');
}

// Offline reservation storage
export async function saveOfflineReservation(reservation) {
  await db.reservations.put(reservation);
}

export async function getOfflineReservations() {
  return await db.reservations
    .where('status')
    .equals('active')
    .toArray();
}

export async function getOfflineReservation(reservationId) {
  return await db.reservations.get(reservationId);
}

// Offline transaction storage
export async function saveOfflineTransaction(transaction) {
  await db.offlineTransactions.put(transaction);
}

export async function getOfflineTransactions() {
  return await db.offlineTransactions
    .orderBy('createdAt')
    .toArray();
}
