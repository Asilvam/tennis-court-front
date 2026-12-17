import { test } from 'node:test';
import assert from 'node:assert/strict';
import {registrationState, enrollmentFor, categoriesFor, singleEnrollmentIssue, pendingCheckout, highlightTournament, enrollmentLabel, validTournamentReference, registrationDateLabel, dateLabel} from '../src/features/tournaments/domain/memberTournaments.ts';
const now = Date.parse('2027-01-10T12:00:00Z');
const item = {_id:'aaaaaaaaaaaaaaaaaaaaaaaa', title:'Torneo', category:'3', modality:'SINGLES', visibility:'MEMBERS', capacity:16, occupied:8, available:8, waiting:0, confirmed:6, registrationAvailable:true, startsAt:'2027-01-22', endsAt:'2027-01-24', registration:{enabled:true,opensAt:'2027-01-04T12:00:00Z',closesAt:'2027-01-17T12:00:00Z',memberFee:10000,externalFee:0,paymentMethods:['BANK_TRANSFER']}};
const profile={name:'Socio CTQ', email:'socio@example.com', cellular:'+56912345678',categories:['3'],canEnroll:true};
const entry={id:'bbbbbbbbbbbbbbbbbbbbbbbb',tournamentId:item._id,publicReference:'tournament-cccccccc-cccc-4ccc-8ccc-cccccccccccc',status:'ACTIVE',expiresAt:'2027-01-11T12:00:00Z',participants:[],payment:{status:'PENDING',method:'MERCADO_PAGO',amount:10000}};
test('registration state is closed before open, after closure or manual closure; waitlist requires no capacity',()=>{
 assert.equal(registrationState(item,now),'OPEN');
 assert.equal(registrationState(item,Date.parse('2027-01-01')),'UPCOMING');
 assert.equal(registrationState(item,Date.parse('2027-01-17T12:00:00Z')),'CLOSED');
 assert.equal(registrationState({...item,registrationClosedAt:'2027-01-09'},now),'CLOSED');
 assert.equal(registrationState({...item,registrationAvailable:false},now),'CLOSED');
 assert.equal(registrationState({...item,available:0},now),'WAITLIST');
});
test('a member must have the right category, contact data, payment method and acceptance',()=>{
 assert.equal(singleEnrollmentIssue(item,profile,'3','BANK_TRANSFER',true,now),'');
 assert.ok(singleEnrollmentIssue(item,{...profile,canEnroll:false},'3','BANK_TRANSFER',true,now));
 assert.ok(singleEnrollmentIssue(item,{...profile,cellular:''},'3','BANK_TRANSFER',true,now));
 assert.ok(singleEnrollmentIssue(item,profile,'2','BANK_TRANSFER',true,now));
 assert.ok(singleEnrollmentIssue(item,profile,'3','MERCADO_PAGO',true,now));
 assert.ok(singleEnrollmentIssue(item,profile,'3','BANK_TRANSFER',false,now));
 assert.ok(singleEnrollmentIssue({...item,modality:'DOUBLES'},profile,'3','BANK_TRANSFER',true,now));
 assert.deepEqual(categoriesFor({...item,category:'Todo competidor'},{...profile,categories:['3','Dobles']}),['3']);
});
test('free and waitlisted singles can enroll without starting checkout',()=>{
 assert.equal(singleEnrollmentIssue({...item,registration:{...item.registration,memberFee:0}},profile,'3','',true,now),'');
 assert.equal(singleEnrollmentIssue({...item,available:0},profile,'3','BANK_TRANSFER',true,now),'');
 assert.equal(pendingCheckout({...entry,status:'WAITLISTED'},now),false);
 assert.equal(enrollmentLabel({...entry,status:'WAITLISTED'}),'Lista de espera');
});
test('a checkout requires an active pending unexpired MP payment',()=>{
 assert.equal(pendingCheckout(entry,now),true);
 assert.equal(pendingCheckout({...entry,payment:{...entry.payment,status:'CONFIRMED'}},now),false);
 assert.equal(pendingCheckout(entry,Date.parse('2027-01-11T12:00:00Z')),false);
 assert.equal(pendingCheckout({...entry,payment:{...entry.payment,method:'BANK_TRANSFER'}},now),false);
});
test('the latest current enrollment wins over cancelled history and reference is validated',()=>{
 const cancelled={...entry,status:'CANCELLED'};
 assert.equal(enrollmentFor([cancelled,entry],item._id),entry);
 assert.equal(enrollmentFor([entry],'another'),undefined);
 assert.equal(validTournamentReference(entry.publicReference),true);
 assert.equal(validTournamentReference('https://bad.example'),false);
});
test('hero omits historical championships and prioritizes open registration',()=>{
 const old={...item,_id:'old',endsAt:'2026-12-01'};
 const future={...item,_id:'future',registrationAvailable:false};
 assert.equal(highlightTournament([old,future,item],new Date(now)),item);
 assert.equal(highlightTournament([old],new Date(now)),undefined);
});

test('calendar dates do not shift to the previous day in Chile; explicit payment times remain instants',()=>{
 const dates={...item,registration:{...item.registration,opensAt:'2026-12-16T00:00:00.000Z',closesAt:'2026-12-31T00:00:00.000Z'}};
 assert.equal(registrationDateLabel(dates.registration.opensAt),'16/12/2026');
 assert.equal(registrationDateLabel(dates.registration.closesAt),'31/12/2026');
 assert.equal(dateLabel('2026-12-16T00:00:00.000Z',true),'15/12/2026, 21:00');
 assert.equal(registrationState(dates,Date.parse('2026-12-16T02:59:59Z')),'UPCOMING');
 assert.equal(registrationState(dates,Date.parse('2026-12-16T03:00:00Z')),'OPEN');
 assert.equal(registrationState(dates,Date.parse('2027-01-01T02:59:59Z')),'OPEN');
 assert.equal(registrationState(dates,Date.parse('2027-01-01T03:00:00Z')),'CLOSED');
 const winter={...dates,registration:{...dates.registration,opensAt:'2027-07-01',closesAt:'2027-07-04'}};
 assert.equal(registrationState(winter,Date.parse('2027-07-01T03:59:59Z')),'UPCOMING');
 assert.equal(registrationState(winter,Date.parse('2027-07-01T04:00:00Z')),'OPEN');
 assert.equal(registrationState(winter,Date.parse('2027-07-05T03:59:59Z')),'OPEN');
 assert.equal(registrationState(winter,Date.parse('2027-07-05T04:00:00Z')),'CLOSED');
});
