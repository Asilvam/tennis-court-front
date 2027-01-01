import type { MembershipDue } from './membershipPayments';
import { reservationReturnPath, reservationReturnReference } from './reservationPaymentReturn.ts';

export const membershipReference = (value: string | null): value is string =>
  !!value && /^membership-[a-f\d-]{36}$/i.test(value);

export function safeMembershipCheckoutUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      /^(www\.|sandbox\.)?mercadopago\.(cl|com|com\.ar|com\.br)$/.test(url.hostname)
      ? url.href : null;
  } catch { return null; }
}

export function memberCheckoutIdentity(ids: string[], previous?: { hash: string; key: string }, create = () => crypto.randomUUID()) {
  const hash = JSON.stringify([...new Set(ids)].sort());
  return previous?.hash === hash ? previous : { hash, key: create() };
}

export function paymentLoginReturn(value: unknown): string {
  if (typeof value !== 'string') return '/';
  // Return to a club championship after signing in. Never accept an external URL.
  if (value === '/tournaments' || /^\/tournaments\/[a-f0-9]{24}$/i.test(value)) return value;
  if (value.startsWith('/tournaments/return?')) {
    try {
      const url = new URL(value, 'https://ctq.invalid');
      const reference = url.searchParams.get('reference');
      return url.origin === 'https://ctq.invalid' && url.pathname === '/tournaments/return' &&
        reference && /^tournament-[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(reference)
        ? '/tournaments/return?reference=' + encodeURIComponent(reference) : '/';
    } catch { return '/'; }
  }
  if (value.startsWith('/payment/')) {
    try {
      const url = new URL(value, 'https://ctq.invalid');
      const reference = reservationReturnReference(url.searchParams);
      return url.origin === 'https://ctq.invalid' && reservationReturnPath(url.pathname) && reference
        ? `${url.pathname}?reservation=${encodeURIComponent(reference)}` : '/';
    } catch { return '/'; }
  }
  if (value === '/monthlypayments') return value;
  if (!value.startsWith('/monthlypayments?') && !value.startsWith('/monthlypayments/return?')) return '/';
  try {
    const url = new URL(value, 'https://ctq.invalid');
    const reference = url.searchParams.get('reference');
    if (url.origin !== 'https://ctq.invalid' || !membershipReference(reference)) return '/';
    if (url.pathname === '/monthlypayments/return') return `/monthlypayments/return?reference=${reference}`;
    return url.pathname === '/monthlypayments'
      ? legacyMembershipReturn(url.searchParams) || `/monthlypayments?reference=${reference}` : '/';
  } catch { return '/'; }
}

export function legacyMembershipReturn(params: URLSearchParams): string | null {
  const reference = params.get('reference');
  const returned = ['payment_id', 'collection_id', 'collection_status', 'status', 'preference_id'].some(key => params.has(key));
  return returned && membershipReference(reference) ? `/monthlypayments/return?reference=${reference}` : null;
}

export const membershipSessionPath = (path: string) => path === '/monthlypayments' || path === '/monthlypayments/return';

export function selectableMemberDues(dues: MembershipDue[], beneficiaryIds: string[], through?: string) {
  return dues.filter(row => row.status === 'OPEN' && beneficiaryIds.includes(row.beneficiaryId) && (!through || row.period <= through));
}

export function paymentPeriods(dues: MembershipDue[], currentPeriod: string) {
  const periods = [...new Set(dues.map(row => row.period))].sort();
  const required = periods.filter(period => period <= currentPeriod);
  return [...required.slice(-1), ...periods.filter(period => period > currentPeriod)];
}

export function canChangeCheckout(payment: MemberPaymentState) {
  return payment.status === 'PENDING' && payment.checkoutStatus === 'READY' &&
    !payment.providerPaymentId && !payment.providerStatus;
}

export function closedCheckoutMatches(payment: MemberPaymentState, result: { reference?: string; status?: string } | null) {
  return canChangeCheckout(payment) && result?.reference === payment.reference && result.status === 'CANCELLED';
}

export function matchesCheckout(dues: MembershipDue[], payment: MemberPaymentState) {
  return payment.allocations.length === dues.length &&
    dues.every(due => payment.allocations.some(row =>
      row.beneficiaryId === due.beneficiaryId && row.period === due.period && row.amount === due.amount));
}

export interface MembershipAccess {
  financiallyRestricted: boolean;
  canPay?: boolean;
  householdHasOverdueDues?: boolean;
  canReserve?: boolean;
  reason: string | null;
  mpEnabled: boolean;
  name: string;
  role: string;
  memberId: string;
}

export function reservationAllowed(user: { canReserve?: boolean; financiallyRestricted?: boolean } | null | undefined) {
  return user?.canReserve !== false && !user?.financiallyRestricted;
}
export interface MemberPaymentState {
  reference: string;
  status: string;
  amount: number;
  initPoint: string | null;
  providerPaymentId: string | null;
  providerStatus?: string | null;
  checkoutStatus: string;
  allocations: { beneficiaryId: string; name: string; period: string; amount: number }[];
}
