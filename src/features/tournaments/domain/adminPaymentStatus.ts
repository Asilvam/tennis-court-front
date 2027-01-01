/** Display-only status: a reported transfer is awaiting review even if the API
 * continues to represent it as PENDING. Never send this derived value to the API. */
export function adminPaymentStatus(payment: { status: string; method?: string; bankReference?: string }) {
  return payment.status === 'PENDING' && payment.method === 'BANK_TRANSFER' && payment.bankReference?.trim()
    ? 'REVIEW_REQUIRED' : payment.status;
}
