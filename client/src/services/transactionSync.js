import {
  db,
  getOfflineTransactions,
  saveOfflineTransaction
} from './database';

import {
  syncTransaction,
  cancelTransaction
} from './api';

async function confirmLocalCancellation(transaction, cancellation) {
  await db.transaction(
    'rw',
    db.reservations,
    db.offlineTransactions,
    async () => {
      const currentTransaction = await db.offlineTransactions.get(
        transaction.id
      );

      if (!currentTransaction) {
        throw new Error('Local transaction record not found.');
      }

      // Prevent restoring the reservation more than once.
      if (currentTransaction.status === 'cancelled') {
        return;
      }

      const reservation = await db.reservations.get(
        currentTransaction.reservationId
      );

      if (!reservation) {
        throw new Error('Local reservation record not found.');
      }

      const amountKobo = currentTransaction.amountKobo;
      const currentSpent = reservation.spentKobo || 0;

      if (currentSpent < amountKobo) {
        throw new Error('Local reservation spending is inconsistent.');
      }

      const newSpent = currentSpent - amountKobo;

      await db.reservations.update(reservation.id, {
        spentKobo: newSpent,
        remainingKobo: reservation.allocatedKobo - newSpent
      });

      await db.offlineTransactions.update(transaction.id, {
        status: 'cancelled',
        serverSyncStatus: 'synced',
        cancellationSyncStatus: 'confirmed',
        serverStatus: cancellation.status,
        cancellationConfirmedAt: new Date().toISOString(),
        syncError: null
      });
    }
  );
}

export async function syncPendingTransactions(accessToken) {
  const transactions = await getOfflineTransactions();

  const pending = transactions.filter((transaction) =>
    ['pending_reconciliation', 'cancellation_requested'].includes(
      transaction.status
    )
  );

  const results = [];

  for (const transaction of pending) {
    let currentTransaction = transaction;

    try {
      // First submit the transaction to the backend if necessary.
      if (currentTransaction.serverSyncStatus !== 'synced') {
        await syncTransaction(accessToken, currentTransaction);

        currentTransaction = {
          ...currentTransaction,
          serverSyncStatus: 'synced',
          syncError: null
        };

        await saveOfflineTransaction(currentTransaction);
      }

      // Process cancellation only after backend synchronization.
      if (currentTransaction.status === 'cancellation_requested') {
        const cancellation = await cancelTransaction(
          accessToken,
          currentTransaction.id
        );

        await confirmLocalCancellation(
          currentTransaction,
          cancellation
        );

        results.push({
          id: currentTransaction.id,
          success: true,
          cancelled: true
        });

        continue;
      }

      results.push({
        id: currentTransaction.id,
        success: true
      });
    } catch (error) {
      currentTransaction = {
        ...currentTransaction,
        syncError: error.message,
        cancellationSyncStatus:
          currentTransaction.status === 'cancellation_requested'
            ? 'failed'
            : currentTransaction.cancellationSyncStatus
      };

      await saveOfflineTransaction(currentTransaction);

      results.push({
        id: currentTransaction.id,
        success: false,
        error: error.message
      });
    }
  }

  return results;
}