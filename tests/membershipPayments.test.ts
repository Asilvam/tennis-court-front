import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advancePeriods,
  bankPaymentPayload,
  bankRequestIdentity,
  billingToday,
  billingPeriodLabel,
  billingPeriodShortLabel,
  mandatoryFamilyDueIds,
  paymentMethodLabel,
  paymentStatusLabel,
  selectedDuesTotal,
  toggleDueSelection,
  type BankDraft,
  type BillingContext,
} from '../src/utils/membershipPayments.ts';

const now = new Date('2026-10-17T15:00:00Z');
test('billing period keeps full desktop label and compact month-year for mobile', () => {
  assert.equal(billingPeriodLabel('2026-11'), 'noviembre de 2026');
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  for (const [index, month] of months.entries()) {
    assert.equal(billingPeriodShortLabel(`2026-${String(index + 1).padStart(2, '0')}`), `${month}-26`);
  }
  assert.equal(billingPeriodShortLabel('2027-01'), 'ene-27');
});
const context: BillingContext = {
  memberId: 'titular',
  members: [
    {
      id: 'titular',
      name: 'usuario test 1',
      email: 'test1@example.invalid',
      memberType: 'Titular',
      active: true,
      enrolled: true,
    },
    {
      id: 'carga',
      name: 'usuario test 2',
      email: 'test2@example.invalid',
      memberType: 'Carga',
      active: true,
      enrolled: true,
    },
  ],
  dues: [
    {
      id: 't-oct',
      beneficiaryId: 'titular',
      period: '2026-10',
      amount: 180,
      status: 'OPEN',
      pricingMode: 'TEST',
      dueAt: '2026-11-06T03:00:00Z',
    },
    {
      id: 't-nov',
      beneficiaryId: 'titular',
      period: '2026-11',
      amount: 180,
      status: 'OPEN',
      pricingMode: 'TEST',
      dueAt: '2026-12-06T03:00:00Z',
    },
    {
      id: 'c-oct',
      beneficiaryId: 'carga',
      period: '2026-10',
      amount: 50,
      status: 'OPEN',
      pricingMode: 'TEST',
      dueAt: '2026-11-06T03:00:00Z',
    },
  ],
};
const draft: BankDraft = {
  method: 'BANK_TRANSFER',
  payerId: 'titular',
  payerName: '',
  reference: '  BANK-123  ',
  receivedDate: '2026-10-16',
  amount: '230',
  notes: '  Verificado  ',
  verified: true,
};

test('non-collectible history and void dues are never selected or demanded before a new quota', () => {
  const renewed = structuredClone(context);
  renewed.dues[0].status = 'ARCHIVED';
  assert.deepEqual(toggleDueSelection(renewed.dues, [], 't-nov'), ['t-nov']);
  assert.equal(bankPaymentPayload(renewed, ['t-nov', 'c-oct'], draft, now).amount, 230);
  assert.throws(() => bankPaymentPayload(renewed, ['t-oct'], { ...draft, amount: '180' }, now), /disponible/);
  renewed.dues[0].status = 'VOID';
  assert.deepEqual(toggleDueSelection(renewed.dues, [], 't-oct'), []);
  assert.equal(paymentStatusLabel('ARCHIVED'), 'Histórico no exigible');
  assert.equal(paymentStatusLabel('VOID'), 'Sin cobro por baja');
});

test('cash uses a separate method and never submits a bank reference', () => {
  const payload = bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, method: 'CASH' }, now);
  assert.equal(payload.method, 'CASH');
  assert.equal(payload.amount, 230);
  assert.equal(Object.hasOwn(payload, 'reference'), false);
  assert.equal(paymentMethodLabel('CASH'), 'Efectivo');
});
test('cash requires explicit receipt of the complete amount and cannot bypass full-dues rules', () => {
  assert.throws(() => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, method: 'CASH', verified: false }, now), /efectivo/);
  assert.throws(() => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, method: 'CASH', amount: '229' }, now), /exactamente/);
  assert.throws(() => bankPaymentPayload(context, ['t-nov'], { ...draft, method: 'CASH', amount: '180' }, now), /todas las cuotas/);
});
test('bank reference is optional for transfer and deposit and omitted when blank', () => {
  for (const method of ['BANK_TRANSFER', 'BANK_DEPOSIT'] as const) {
    for (const reference of ['', '   ']) {
      const payload = bankPaymentPayload(
        context,
        ['t-oct', 'c-oct'],
        { ...draft, method, reference },
        now,
      );
      assert.equal(Object.hasOwn(payload, 'reference'), false);
    }
  }
  const supplied = bankPaymentPayload(context, ['t-oct', 'c-oct'], draft, now);
  assert.equal(supplied.reference, 'BANK-123');
  assert.throws(
    () => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, reference: 'x'.repeat(121) }, now),
    /120 caracteres/,
  );
});

test('uses Chile calendar and current plus twelve months across the new year', () => {
  assert.equal(billingToday(new Date('2026-11-01T02:00:00Z')), '2026-10-31');
  assert.equal(advancePeriods(now).length, 13);
  assert.equal(advancePeriods(now)[0], '2026-10');
  assert.equal(advancePeriods(now).at(-1), '2027-10');
});
test('selecting a later due includes earlier unpaid months for that beneficiary only', () => {
  assert.deepEqual(toggleDueSelection(context.dues, [], 't-nov'), ['t-oct', 't-nov']);
  assert.deepEqual(toggleDueSelection(context.dues, ['c-oct'], 't-nov'), [
    'c-oct',
    't-oct',
    't-nov',
  ]);
});
test('removing an older month removes later selected months without removing a carga', () => {
  assert.deepEqual(toggleDueSelection(context.dues, ['t-oct', 't-nov', 'c-oct'], 't-oct'), [
    'c-oct',
  ]);
});
test('settled and unknown dues cannot be selected', () => {
  assert.deepEqual(toggleDueSelection(context.dues, [], 'unknown'), []);
  assert.deepEqual(
    toggleDueSelection(
      context.dues.map((row) => ({ ...row, status: 'PAID' as const })),
      [],
      't-oct',
    ),
    [],
  );
});
test('builds a full bank payment with beneficiary IDs and verified payer identity', () => {
  assert.deepEqual(bankPaymentPayload(context, ['t-oct', 'c-oct'], draft, now), {
    dueIds: ['c-oct', 't-oct'],
    method: 'BANK_TRANSFER',
    payerName: 'usuario test 1',
    payerMemberId: 'titular',
    receivedDate: '2026-10-16',
    reference: 'BANK-123',
    amount: 230,
    notes: 'Verificado',
    verified: true,
  });
});
test('automatically totals full dues of the selected titular and carga only', () => {
  assert.equal(selectedDuesTotal(context.dues, ['t-oct', 'c-oct']), 230);
  assert.equal(selectedDuesTotal(context.dues, ['t-oct']), 180);
  assert.equal(selectedDuesTotal(context.dues, ['c-oct']), 50);
});
test('requires all issued household dues through the selected advance month', () => {
  assert.deepEqual(mandatoryFamilyDueIds(context, '2026-10'), ['t-oct', 'c-oct']);
  assert.deepEqual(mandatoryFamilyDueIds(context, '2026-11'), ['t-oct', 't-nov', 'c-oct']);
  assert.throws(() => bankPaymentPayload(context, ['c-oct'], { ...draft, amount: '50' }, now), /todas las cuotas/);
  assert.throws(() => bankPaymentPayload(context, ['t-oct'], { ...draft, amount: '180' }, now), /todas las cuotas/);
  const advance = bankPaymentPayload(context, ['t-oct', 'c-oct', 't-nov'], {
    ...draft, amount: '410',
  }, now);
  assert.equal(advance.payerName, 'usuario test 1');
  assert.equal(advance.payerMemberId, 'titular');
  const future = structuredClone(context);
  future.dues.push({ ...future.dues[2], id: 'c-nov', period: '2026-11' });
  assert.throws(() => bankPaymentPayload(future, ['t-oct', 'c-oct', 't-nov'], {
    ...draft, amount: '410',
  }, now), /todas las cuotas/);
  assert.equal(bankPaymentPayload(future, ['t-oct', 'c-oct', 't-nov', 'c-nov'], {
    ...draft, amount: '460',
  }, now).amount, 460);
});
test('only open current-or-past dues of active enrolled family members are mandatory', () => {
  const household = structuredClone(context);
  household.members.push(
    { ...household.members[1], id: 'inactive-carga', active: false },
    { ...household.members[1], id: 'unenrolled-carga', enrolled: false },
  );
  household.dues.push(
    { ...household.dues[2], id: 'inactive-due', beneficiaryId: 'inactive-carga' },
    { ...household.dues[2], id: 'unenrolled-due', beneficiaryId: 'unenrolled-carga' },
    { ...household.dues[2], id: 'future-due', period: '2026-12' },
    { ...household.dues[2], id: 'paid-due', status: 'PAID' },
  );
  assert.deepEqual(mandatoryFamilyDueIds(household, '2026-11'), ['t-oct', 't-nov', 'c-oct']);
});
test('the automatic amount resets to zero when selection is cleared', () => {
  assert.equal(selectedDuesTotal(context.dues, []), 0);
});
test('the automatic amount follows consecutive-month selection and removal', () => {
  const selected = toggleDueSelection(context.dues, ['c-oct'], 't-nov');
  assert.equal(selectedDuesTotal(context.dues, selected), 410);
  assert.equal(selectedDuesTotal(context.dues, toggleDueSelection(context.dues, selected, 't-oct')), 50);
});
test('repeated IDs cannot double the displayed selected amount', () => {
  assert.equal(selectedDuesTotal(context.dues, ['t-oct', 't-oct']), 180);
  assert.throws(() => bankPaymentPayload(context, ['t-oct', 't-oct'], { ...draft, amount: '180' }, now), /duplicados/);
});
for (const amount of ['229', '231', '0', '-230', '230.5', '230e0', '', 'invalid'])
  test(`rejects incomplete, excess or invalid amount ${amount}`, () => {
    assert.throws(
      () => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, amount }, now),
      /monto recibido/,
    );
  });
test('rejects unverified income and invalid payer', () => {
  assert.throws(
    () => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, verified: false }, now),
    /Verifica|verificaste/,
  );
  assert.throws(
    () => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, payerId: 'missing' }, now),
    /titular/,
  );
});
test('bank deposit is registered under the titular, never under an external payer', () => {
  assert.equal(bankPaymentPayload(context, ['t-oct', 'c-oct'], {
    ...draft, method: 'BANK_DEPOSIT',
  }, now).method, 'BANK_DEPOSIT');
  assert.throws(() => bankPaymentPayload(context, ['t-oct', 'c-oct'], {
    ...draft, payerId: '', payerName: 'Persona externa',
  }, now), /titular/);
});
test('rejects future and nonexistent dates', () => {
  for (const receivedDate of ['2026-10-18', '2026-02-30', '16/10/2026', ''])
    assert.throws(
      () => bankPaymentPayload(context, ['t-oct', 'c-oct'], { ...draft, receivedDate }, now),
      /fecha/,
    );
});
test('does not skip unpaid months or exceed current plus twelve months', () => {
  assert.throws(
    () => bankPaymentPayload(context, ['t-nov'], { ...draft, amount: '180' }, now),
    /todas las cuotas/,
  );
  const future = {
    ...context,
    dues: [...context.dues, { ...context.dues[0], id: 't-nov-2027', period: '2027-11' }],
  };
  assert.throws(
    () => bankPaymentPayload(future, ['t-oct', 'c-oct', 't-nov', 't-nov-2027'], { ...draft, amount: '590' }, now),
    /meses consecutivos/,
  );
});
test('accepts complete manual payment through the twelfth future month', () => {
  const future = {
    ...context,
    dues: [...context.dues, { ...context.dues[0], id: 't-oct-2027', period: '2027-10' }],
  };
  const payload = bankPaymentPayload(
    future,
    ['t-oct', 'c-oct', 't-nov', 't-oct-2027'],
    { ...draft, amount: '590' },
    now,
  );
  assert.equal(payload.amount, 590);
});
test('rejects duplicate, missing, settled and mixed-pricing quotas', () => {
  assert.throws(() => bankPaymentPayload(context, ['t-oct', 't-oct'], draft, now), /duplicados/);
  assert.throws(() => bankPaymentPayload(context, ['missing'], draft, now), /disponible/);
  assert.throws(
    () =>
      bankPaymentPayload(
        { ...context, dues: context.dues.map((row) => ({ ...row, status: 'PAID' })) },
        ['t-oct'],
        draft,
        now,
      ),
    /disponible/,
  );
  assert.throws(
    () =>
      bankPaymentPayload(
        {
          ...context,
          dues: context.dues.map((row) => ({
            ...row,
            pricingMode: row.beneficiaryId === 'carga' ? 'STANDARD' : 'TEST',
          })),
        },
        ['t-oct', 'c-oct'],
        draft,
        now,
      ),
    /mezcles/,
  );
});
test('does not register an inactive or unenrolled member implicitly', () => {
  assert.throws(
    () =>
      bankPaymentPayload(
        { ...context, members: context.members.map((person) => ({ ...person, active: false })) },
        ['t-oct', 'c-oct'],
        draft,
        now,
      ),
    /revisión administrativa/,
  );
  assert.throws(
    () =>
      bankPaymentPayload(
        { ...context, members: context.members.map((person) => ({ ...person, enrolled: false })) },
        ['t-oct', 'c-oct'],
        draft,
        now,
      ),
    /revisión administrativa/,
  );
});
test('reuses the request key after an uncertain response; changes require a new identity', () => {
  const payload = bankPaymentPayload(context, ['t-oct', 'c-oct'], draft, now);
  const request = bankRequestIdentity(payload, undefined, () => 'request-one');
  assert.equal(bankRequestIdentity(payload, request, () => 'unused').key, 'request-one');
  assert.equal(
    bankRequestIdentity({ ...payload, reference: 'BANK-OTHER' }, request, () => 'request-two').key,
    'request-two',
  );
});
test('history labels distinguish banking from Mercado Pago', () => {
  assert.equal(paymentMethodLabel('BANK_TRANSFER'), 'Transferencia bancaria');
  assert.equal(paymentMethodLabel('BANK_DEPOSIT'), 'Depósito bancario');
  assert.equal(paymentMethodLabel('MERCADO_PAGO'), 'Mercado Pago');
});
