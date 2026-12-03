
import {
  getNigerianBanks,
  resolveBankAccount,
  processOfflineTransfer,
  getOfflineTransferStatus,
} from '../services/offlineTransferService.js';

export async function getBanks(req, res) {
  try {
    const banks = await getNigerianBanks();

    return res.status(200).json({
      success: true,
      banks: Array.isArray(banks) ? banks : [],
    });
  } catch (error) {
    console.error('Get banks error:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to retrieve banks.',
    });
  }
}

export async function resolveAccount(req, res) {
  try {
    const { accountNumber, bankCode } = req.body || {};

    if (
      typeof accountNumber !== 'string' ||
      !/^\d{10}$/.test(accountNumber) ||
      typeof bankCode !== 'string' ||
      !bankCode.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'A valid 10-digit account number and bank code are required.',
      });
    }

    const result = await resolveBankAccount(
      accountNumber,
      bankCode.trim()
    );

    return res.status(200).json({
      success: true,
      account: result?.data ?? result,
    });
  } catch (error) {
    console.error('Resolve account error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to verify this account.',
    });
  }
}

export async function processGuestOfflineTransfer(req, res) {
  try {
    const { transactionId, payload, signature } = req.body || {};

    if (
      typeof transactionId !== 'string' ||
      typeof payload !== 'string' ||
      typeof signature !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Transaction ID, signed payload and signature are required.',
      });
    }

    // Validate the transaction ID format.
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(transactionId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid transaction ID.',
      });
    }

    // Ed25519 signatures are 64 bytes, represented as 128 hex characters.
    if (!/^[0-9a-f]{128}$/i.test(signature)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid transaction signature.',
      });
    }

    let parsedPayload;

    try {
      parsedPayload = JSON.parse(payload);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'The transaction payload is not valid JSON.',
      });
    }

    // The URL transaction ID must match the ID inside the signed payload.
    if (parsedPayload.transactionId !== transactionId) {
      return res.status(400).json({
        success: false,
        message: 'Transaction ID does not match the signed payload.',
      });
    }

    // Pass the exact original payload string.
    // Do not stringify parsedPayload again: the signature covers the original bytes.
    const result = await processOfflineTransfer({
      payloadString: payload,
      signature,
    });

    if (!result || result.success !== true) {
      return res.status(400).json({
        success: false,
        message: result?.message || 'Sandbox verification failed.',
      });
    }

    return res.status(200).json({
      success: true,
      message: result.message,
      transaction: {
        transactionId,
        amountKobo: parsedPayload.amountKobo,
        recipientName: result.recipientName,
        recipientBank: parsedPayload.bankName,
        status: result.status,
        paystackStatus: result.paystack?.status,
        transferFeeKobo: result.transferFeeKobo,
        stampDutyKobo: result.stampDutyKobo,
        totalFeeKobo: result.totalFeeKobo,
        totalDebitKobo: result.totalDebitKobo,
        reference: result.transaction_id || transactionId,
      },
    });
  } catch (error) {
    console.error('Guest offline transfer processing error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to process this transfer.',
    });
  }
}

export async function getGuestOfflineTransferStatus(req, res) {
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const { transactionId } = req.params;

  if (!uuidPattern.test(transactionId || '')) {
    return res.status(400).json({
      success: false,
      message: 'Invalid transaction ID.',
    });
  }

  try {
    const transferStatus = await getOfflineTransferStatus(transactionId);
    return res.status(200).json({ success: true, ...transferStatus });
  } catch (error) {
    const notFound = error.message === 'Transfer was not found.';
    return res.status(notFound ? 404 : 500).json({
      success: false,
      message: error.message || 'Transfer status is unavailable.',
    });
  }
}
