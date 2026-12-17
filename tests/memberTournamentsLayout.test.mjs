import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../src/features/tournaments/MemberTournaments.tsx',import.meta.url),'utf8');
const hero=readFileSync(new URL('../src/features/tournaments/components/HomeTournamentFeature.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/features/tournaments/styles/MemberTournaments.css',import.meta.url),'utf8');
test('catalog uses compact single-link rows and no manual update control',()=>{
 const card=src.slice(src.indexOf('function TournamentCard'),src.indexOf('function SingleRegistration'));
 const catalog=src.slice(src.indexOf('function Catalog'),src.indexOf('export default function MemberTournaments'));
 assert.match(card,/className="ctq-public-card-link"/);
 assert.doesNotMatch(card,/ctq-public-primary|<progress|<button/);
 assert.doesNotMatch(catalog,/>Actualizar</);
 assert.match(css,/\.ctq-public-card-link\s*\{[^}]*grid-template-columns:88px/);
});
test('detail prioritizes the personal enrollment, hides refresh after confirmation',()=>{
 const detail=src.slice(src.indexOf('function TournamentDetail'),src.indexOf('function Catalog'));
 assert.ok(detail.indexOf('<EnrollmentPanel')<detail.indexOf('Bases del campeonato'));
 assert.match(src,/!confirmed && \(entry.status==='ACTIVE' \|\| entry.status==='WAITLISTED'\).*Actualizar estado/);
 assert.match(detail,/registrationDateLabel\(item.registration.opensAt\)/);
 assert.doesNotMatch(detail,/>Actualizar</);
});
test('hero repeats no club logo when no official poster is present',()=>{
 assert.match(hero,/next.hasPoster&&!posterFailed && <img/);
 assert.doesNotMatch(hero,/logo_circ_ctq|ctq-public-primary/);
 assert.match(hero,/ctq-home-tournament-link/);
});