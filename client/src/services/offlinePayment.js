
import {
  db,
  getDeviceKey,
  getOfflineReservations
} from './database';

import { signPayload } from '../modules/crypto/cryptoEngine';

async function allocateDeviceCounter() {
  return await db.transaction('rw', db.deviceKeys, async () => {
    const device = await db.deviceKeys.get('current');

    if (!device?.deviceId || !device?.privateKey) {
      throw new Error('This device has not been registered.');
    }

    const nextCounter = (device.counter || 0) + 1;

    await db.deviceKeys.update('current', {
      counter: nextCounter
    });

    return {
      counter: nextCounter,
      device
    };
  });
}

export async function createOfflinePayment(
  paymentType,
  destination,
  amountKobo,
  description = ''
) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error('Enter a valid payment amount.');
  }

  if (!['internal_transfer', 'external_payout'].includes(paymentType)) {
    throw new Error('Invalid payment type.');
  }

  if (paymentType === 'internal_transfer' && !destination.walletId?.trim()) {
    throw new Error('Enter the recipient OfflinePay wallet ID.');
  }

  if (paymentType === 'external_payout') {
    if (!destination.bankName?.trim()) {
      throw new Error('Enter the recipient bank.');
    }

    if (!/^\d{10}$/.test(destination.accountNumber || '')) {
      throw new Error('Enter a valid 10-digit account number.');
    }
  }

  const device = await getDeviceKey();

  if (!device?.deviceId || !device?.privateKey) {
    throw new Error('Register this device before making payments.');
  }

  const reservations = await getOfflineReservations();

  const reservation = reservations.find((item) => {
    const remaining = item.allocatedKobo - item.spentKobo;

    return (
      item.deviceId === device.deviceId &&
      item.status === 'active' &&
      new Date(item.expiresAt).getTime() > Date.now() &&
      remaining >= amountKobo
    );
  });

  if (!reservation) {
    throw new Error('Insufficient available offline reservation.');
  }

  const transactionId = crypto.randomUUID();

  const { counter, device: currentDevice } =
    await allocateDeviceCounter();

  const payload = {
    version: 1,
    transactionId,
    paymentType,
    senderDeviceId: currentDevice.deviceId,
    recipientWalletId:
      paymentType === 'internal_transfer'
        ? destination.walletId.trim()
        : null,
    bankName:
      paymentType === 'external_payout'
        ? destination.bankName.trim()
        : null,
    accountNumber:
      paymentType === 'external_payout'
        ? destination.accountNumber
        : null,
    reservationId: reservation.id,
    amountKobo,
    currency: 'NGN',
    description: description.trim(),
    deviceCounter: counter,
    reservationExpiresAt: reservation.expiresAt
  };

  const canonicalPayload = JSON.stringify(payload);
  const signature = await signPayload(canonicalPayload);

  const updatedReservation = await db.transaction(
    'rw',
    db.reservations,
    db.offlineTransactions,
    async () => {
      const currentReservation = await db.reservations.get(
        reservation.id
      );

      if (!currentReservation || currentReservation.status !== 'active') {
        throw new Error('Reservation is no longer active.');
      }

      const remaining =
        currentReservation.allocatedKobo -
        currentReservation.spentKobo;

      if (
        new Date(currentReservation.expiresAt).getTime() <= Date.now() ||
        remaining < amountKobo
      ) {
        throw new Error('Insufficient remaining offline funds.');
      }

      const newSpent = currentReservation.spentKobo + amountKobo;

      await db.reservations.update(reservation.id, {
        spentKobo: newSpent,
        remainingKobo:
          currentReservation.allocatedKobo - newSpent
      });

      await db.offlineTransactions.add({
        id: transactionId,
        reservationId: reservation.id,
        deviceId: currentDevice.deviceId,
        paymentType,
        amountKobo,
        currency: 'NGN',
        deviceCounter: counter,
        payload,
        signature,
        status: 'pending_reconciliation',
        createdAt: new Date().toISOString()
      });

      return {
        remainingKobo:
          currentReservation.allocatedKobo - newSpent
      };
    }
  );

  return {
    transactionId,
    payload,
    signature,
    remainingKobo: updatedReservation.remainingKobo
  };
}
