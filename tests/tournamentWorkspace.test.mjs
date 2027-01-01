import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adminPaymentStatus } from '../src/features/tournaments/domain/adminPaymentStatus.ts';
import { enrollmentLabel } from '../src/features/tournaments/domain/memberTournaments.ts';

test('reported bank transfers appear in review without mutating the payment API state', () => {
  const payment = { status:'PENDING', method:'BANK_TRANSFER', bankReference:'TRX-001' };
  assert.equal(adminPaymentStatus(payment), 'REVIEW_REQUIRED');
  assert.equal(payment.status, 'PENDING');
  assert.equal(adminPaymentStatus({ ...payment, status:'CONFIRMED' }), 'CONFIRMED');
  assert.equal(adminPaymentStatus({ ...payment, bankReference:'' }), 'PENDING');
  assert.equal(adminPaymentStatus({ ...payment, method:'MERCADO_PAGO' }), 'PENDING');
  assert.equal(enrollmentLabel({ status:'ACTIVE', payment:{ ...payment, transferReported:true }}), 'Transferencia en revisión');
  assert.equal(enrollmentLabel({ status:'WAITLISTED', payment:{ ...payment, transferReported:true }}), 'Lista de espera');
});

test('the workspace navigates real enrollment and payment views with the existing API', () => {
  const src = readFileSync(new URL('../src/features/tournaments/AdminTournaments.tsx', import.meta.url),'utf8');
  assert.match(src, /setView\('payments'\)/);
  assert.match(src, /adminPaymentStatus\(row.payment\) === paymentFilter/);
  assert.match(src, /<EnrollmentPaymentDialog/);
  assert.match(src, /listAdminEnrollments\(enrollmentId/);
  const member = readFileSync(new URL('../src/features/tournaments/MemberTournaments.tsx', import.meta.url),'utf8');
  assert.match(member, /token && <button[^>]*.*Mis inscripciones/);
  assert.match(member, /myTournamentEnrollments\(token/);
  assert.match(member, /startTournamentCheckout\(token,entry\)/);
  assert.match(member, /reportTournamentTransfer\(token,entry/);
});
