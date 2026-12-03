const NAIRA_IN_KOBO = 100;

// Paystack's published Nigeria bank-transfer bands, plus the ₦50 stamp duty
// applied to transfers of ₦10,000 and above.
export function calculateTransferFees(amountKobo) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error('Transfer amount must be a positive integer in kobo.');
  }

  const transferFeeKobo = amountKobo <= 5_000 * NAIRA_IN_KOBO
    ? 10 * NAIRA_IN_KOBO
    : amountKobo <= 50_000 * NAIRA_IN_KOBO
      ? 25 * NAIRA_IN_KOBO
      : 50 * NAIRA_IN_KOBO;
  const stampDutyKobo = amountKobo >= 10_000 * NAIRA_IN_KOBO
    ? 50 * NAIRA_IN_KOBO
    : 0;
  const totalFeeKobo = transferFeeKobo + stampDutyKobo;

  return {
    transferFeeKobo,
    stampDutyKobo,
    totalFeeKobo,
    totalDebitKobo: amountKobo + totalFeeKobo,
  };
}
