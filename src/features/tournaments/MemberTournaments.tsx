import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../components/useAuth';
import { publicTournaments, publicTournament, myTournamentEnrollments, memberProfile, enrollSingle, posterUrl, startTournamentCheckout, reconcileTournamentPayment, reportTournamentTransfer, tournamentError } from './services/memberTournamentsApi';
import { activeEnrollment, categoriesFor, currency, dateLabel, enrollmentFor, enrollmentLabel, modalityLabel, categoryLabel, pendingCheckout, registrationDateLabel, registrationLabel, registrationState, singleEnrollmentIssue, todayInChile, validTournamentReference, type VisibleTournament, type MemberEnrollment, type MemberProfile, type PaymentMethod } from './domain/memberTournaments';
import './styles/MemberTournaments.css';

const methodLabel = (method: PaymentMethod) => method === 'BANK_TRANSFER' ? 'Transferencia bancaria' : 'Mercado Pago';

export function TournamentPoster({ item, detail = false }: { item: VisibleTournament; detail?: boolean }) {
  const [failed,setFailed] = useState(false);
  const hasPoster=item.hasPoster && !failed;
  const picture=<img src={hasPoster ? posterUrl(item._id) : '/images/logo_circ_ctq.jpeg'} alt={hasPoster ? 'Afiche de ' + item.title : 'Club de Tenis Quintero'} onError={() => { if (!failed) setFailed(true); }} className={hasPoster ? '' : 'ctq-public-poster-logo'} />;
  return <div className={'ctq-public-poster'+(detail?' ctq-public-poster--detail':'')}>{detail && hasPoster ? <a href={posterUrl(item._id)} target="_blank" rel="noopener noreferrer" aria-label={'Ver afiche de '+item.title}>{picture}</a>:picture}</div>;
}
function TournamentCard({item,entry}:{item:VisibleTournament;entry?:MemberEnrollment}) {
  const state=registrationState(item);
  return <article className="ctq-public-card">
    <Link className="ctq-public-card-link" to={'/tournaments/' + item._id}>
      <TournamentPoster item={item} />
      <div className="ctq-public-card-body">
        <h2>{item.title}</h2>
        <p>{modalityLabel(item.modality)} · {categoryLabel(item.category)} · {item.visibility==='PUBLIC'?'Abierto al público':'Socios'}</p>
        <p>{dateLabel(item.startsAt)} — {dateLabel(item.endsAt)}</p>
        <div className="ctq-public-card-meta">
          <span className="ctq-public-status">{registrationLabel(state)}</span>
          <span>{item.available} de {item.capacity} cupos disponibles</span>
          {entry && activeEnrollment(entry) && <span className="ctq-public-personal-status">{enrollmentLabel(entry)}</span>}
        </div>
        <div className="ctq-public-card-fee"><span>Valor socio</span><strong>{currency(item.registration.memberFee)}</strong></div>
        <span className="ctq-public-card-cta">Ver campeonato</span>
      </div>
    </Link>
  </article>;
}

function SingleRegistration({item,profile,token,onReload}:{item:VisibleTournament;profile:MemberProfile;token:string;onReload:(notice?:string)=>void}) {
  const options=categoriesFor(item,profile);
  const [category,setCategory]=useState(options[0] ?? '');
  const [method,setMethod]=useState<PaymentMethod | ''>('');
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const issue=singleEnrollmentIssue(item,profile,category,method,accepted);
  const eligibilityIssue=singleEnrollmentIssue(item,profile,category,item.registration.paymentMethods[0] ?? '',true);
  if (eligibilityIssue) return <div className="ctq-public-panel"><p role="status">{eligibilityIssue}</p>{!profile.canEnroll ? <Link to="/monthlypayments">Consultar mensualidades</Link> : !profile.cellular || !/^\+?[0-9][0-9 ()-]{6,24}$/.test(profile.cellular) ? <Link to="/profile">Actualizar mi perfil</Link> : null}</div>;
  return <form className="ctq-public-panel ctq-public-form" onSubmit={async event => {
    event.preventDefault();
    if (submitting.current || singleEnrollmentIssue(item,profile,category,method,accepted)) return;
    submitting.current=true; setBusy(true);
    let message='Inscripción registrada. Consulta su estado.';
    try { await enrollSingle(token,item._id,profile,category,item.registration.memberFee ? method : ''); }
    catch(e) { message=tournamentError(e,'No se confirmó la inscripción. Consulta tu estado antes de reintentar.'); }
    finally { submitting.current=false; setBusy(false); onReload(message); }
  }}>
    <h2>Mi inscripción</h2>
    <dl className="ctq-public-data"><div><dt>Participante</dt><dd>{profile.name}</dd></div><div><dt>Correo</dt><dd>{profile.email}</dd></div><div><dt>Celular registrado</dt><dd>{profile.cellular}</dd></div><div><dt>Valor socio</dt><dd>{currency(item.registration.memberFee)}</dd></div></dl>
    <fieldset disabled={busy}>
      <legend>Categoría</legend>
      {options.length===1 ? <p>{options[0]}</p> : <select aria-label="Categoría" value={category} onChange={event=>setCategory(event.target.value)}>{options.map(c=><option key={c} value={c}>{c}</option>)}</select>}
    </fieldset>
    {item.registration.memberFee > 0 && <fieldset disabled={busy}><legend>Medio de pago</legend>{item.registration.paymentMethods.map(m=><label className="ctq-public-choice" key={m}><input type="radio" name="paymentMethod" value={m} checked={method===m} onChange={()=>setMethod(m)}/><span><strong>{methodLabel(m)}</strong><small>{m === 'BANK_TRANSFER' ? 'Informa el pago para su revisión' : 'Paga en línea de forma segura'}</small></span></label>)}</fieldset>}
    <label className="ctq-public-choice"><input type="checkbox" checked={accepted} disabled={busy} onChange={event=>setAccepted(event.target.checked)}/><span>Acepto el reglamento y las condiciones indicadas.</span></label>
    {registrationState(item)==='WAITLIST' && <p>No hay cupos disponibles. Si se libera un cupo, tu inscripción podrá pasar a activa. No se cobra mientras estés en espera.</p>}
    <button className="ctq-public-button ctq-public-primary" type="submit" disabled={busy || !!issue}>{busy?'Guardando…':registrationState(item)==='WAITLIST'?'Ingresar a lista de espera':'Confirmar inscripción'}</button>
  </form>;
}

function EnrollmentPanel({entry,token,onReload}:{entry:MemberEnrollment;token:string;onReload:(notice?:string)=>void}) {
  const [reference,setReference]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const transfer=entry.status==='ACTIVE' && entry.payment.status==='PENDING' && entry.payment.method==='BANK_TRANSFER' && entry.canReportTransfer && !entry.payment.transferReported;
  const confirmed=entry.status==='ACTIVE' && entry.payment.status==='CONFIRMED';
  const checkout=pendingCheckout(entry);
  const reconcile=entry.status==='ACTIVE' && entry.payment.method==='MERCADO_PAGO' && entry.payment.status==='PENDING';
  async function run(action:'checkout'|'reconcile'|'transfer') {
    if(lock.current) return;
    lock.current=true; setBusy(true); setMessage('');
    try {
      if(action==='checkout') { const url=await startTournamentCheckout(token,entry); window.location.assign(url); return; }
      if(action==='transfer') { await reportTournamentTransfer(token,entry,reference.trim()); onReload('Transferencia informada. Pendiente de validación administrativa.'); }
      else { await reconcileTournamentPayment(token,entry); onReload('Consulta enviada. El estado se actualiza al conciliar el pago.'); }
    } catch(e) { setMessage(tournamentError(e,'No se pudo completar la operación. Consulta el estado antes de reintentar.')); }
    finally { lock.current=false; setBusy(false); }
  }
  return <section className={'ctq-public-panel ctq-public-enrollment'+(confirmed?' ctq-public-enrollment--confirmed':'')}>
    <h2>{confirmed && <span className="ctq-public-confirm-icon" aria-hidden="true">✓</span>}{enrollmentLabel(entry)}</h2>
    {entry.teamName && <p>{entry.teamName}</p>}
    <ul>{entry.participants.map((p,i)=><li key={i}>{p.name}{p.category?' · '+categoryLabel(p.category):''}</li>)}</ul>
    <dl className="ctq-public-data"><div><dt>Referencia</dt><dd>{entry.publicReference}</dd></div><div><dt>{confirmed && entry.payment.amount>0?'Importe pagado':'Importe'}</dt><dd>{currency(entry.payment.amount)}</dd></div>{entry.payment.method && <div><dt>Medio de pago</dt><dd>{methodLabel(entry.payment.method)}</dd></div>}{entry.status==='ACTIVE' && entry.payment.status==='PENDING' && entry.expiresAt && <div><dt>Plazo de pago</dt><dd>{dateLabel(entry.expiresAt,true)}</dd></div>}</dl>
    {entry.status==='WAITLISTED' && <p>Tu inscripción queda en espera hasta que se libere un cupo. No pagues todavía.</p>}
    {checkout && <button type="button" className="ctq-public-button ctq-public-primary" disabled={busy} onClick={()=>void run('checkout')}>Pagar con Mercado Pago</button>}
    {reconcile && <button type="button" className="ctq-public-button" disabled={busy} onClick={()=>void run('reconcile')}>Consultar pago</button>}
    {entry.payment.transferReported && entry.payment.status==='PENDING' && <p>Transferencia informada; pendiente de validación por el club.</p>}
    {transfer && <form className="ctq-public-form" onSubmit={event=>{event.preventDefault(); if(reference.trim()) void run('transfer');}}>
      <p>Realiza la transferencia a la cuenta oficial comunicada por el club. Informa el número de operación para su revisión.</p>
      <label>Referencia de transferencia<input type="text" value={reference} maxLength={120} required disabled={busy} onChange={event=>setReference(event.target.value)}/></label>
      <button type="submit" className="ctq-public-button" disabled={busy || !reference.trim()}>Informar transferencia</button>
    </form>}
    {message && <p role="status">{message}</p>}
    {!confirmed && (entry.status==='ACTIVE' || entry.status==='WAITLISTED') && <button type="button" className="ctq-public-button" disabled={busy} onClick={()=>onReload()}>Actualizar estado</button>}
  </section>;
}

function TournamentDetail({item,token,rows,privateLoading,privateError,reload}:{item:VisibleTournament;token:string|null;rows:MemberEnrollment[];privateLoading:boolean;privateError:string;reload:(notice?:string)=>void}) {
  const entry=enrollmentFor(rows,item._id);
  const state=registrationState(item);
  const open=state==='OPEN'||state==='WAITLIST';
  const hasActiveEntry=!!entry && activeEnrollment(entry);
  const [profile,setProfile]=useState<MemberProfile|null>(null);
  const [profileError,setProfileError]=useState('');
  const [profileRetry,setProfileRetry]=useState(0);
  useEffect(()=>{
    if(!token || item.modality!=='SINGLES' || !open || privateLoading || privateError || hasActiveEntry) return;
    const controller=new AbortController();
    setProfile(null); setProfileError('');
    void memberProfile(token,controller.signal).then(p=>{if(!controller.signal.aborted)setProfile(p);}).catch(e=>{if(!controller.signal.aborted)setProfileError(tournamentError(e,'No se pudo consultar tu perfil.'));});
    return ()=>controller.abort();
  },[token,item._id,item.modality,open,privateLoading,privateError,hasActiveEntry,profileRetry]);
  return <>
    <div className="ctq-public-detail-nav"><Link className="ctq-public-back" to="/tournaments">← Campeonatos</Link></div>
    <header className="ctq-public-detail">
      <TournamentPoster item={item} detail/>
      <div className="ctq-public-detail-heading">
        <span className="ctq-public-status">{registrationLabel(state)}</span>
        <h1>{item.title}</h1>
        <p>{modalityLabel(item.modality)} · {categoryLabel(item.category)} · {item.visibility==='PUBLIC'?'Abierto al público':'Exclusivo para socios'}</p>
        <p>{dateLabel(item.startsAt)} — {dateLabel(item.endsAt)}</p>
      </div>
    </header>
    <div className="ctq-public-detail-grid">
    <aside className="ctq-public-action-column" aria-label="Mi inscripción y pago">
    {privateLoading && <p role="status">Consultando tu inscripción…</p>}
    {privateError && <p role="alert">{privateError} <button className="ctq-public-button" type="button" onClick={()=>reload()}>Reintentar</button></p>}
    {token && !privateLoading && !privateError && entry && <EnrollmentPanel key={entry.id} entry={entry} token={token} onReload={reload}/>}
    {open && !privateLoading && !privateError && !hasActiveEntry && (
      !token ? <section className="ctq-public-panel"><Link to="/login" state={{from:'/tournaments/'+item._id}} className="ctq-public-button ctq-public-primary">Iniciar sesión para inscribirme</Link></section> :
      item.modality!=='SINGLES' ? <p>La inscripción de parejas y equipos se gestiona con la administración del club por ahora.</p> :
      profileError ? <p role="alert">{profileError} <button className="ctq-public-button" onClick={()=>setProfileRetry(n=>n+1)} type="button">Reintentar</button></p> :
      profile ? <SingleRegistration item={item} profile={profile} token={token} onReload={reload}/> : <p role="status">Consultando tu perfil…</p>
    )}
    </aside>
    <div className="ctq-public-info-column">
    <section className="ctq-public-panel ctq-public-information" aria-label="Información del campeonato">
      <h2>Información del campeonato</h2>
      <dl className="ctq-public-data">
        <div><dt>Inscripciones</dt><dd>{registrationDateLabel(item.registration.opensAt)} — {registrationDateLabel(item.registration.closesAt)}</dd></div>
        <div><dt>Cupos ocupados</dt><dd>{item.occupied} de {item.capacity}{item.available>0?' · '+item.available+' disponibles':''}</dd></div>
        <div><dt>Valor por socio</dt><dd>{currency(item.registration.memberFee)}</dd></div>
        {item.visibility==='PUBLIC' && <div><dt>Valor por externo</dt><dd>{currency(item.registration.externalFee)}</dd></div>}
      </dl>
    </section>
    <section className="ctq-public-panel">
      <h2>Bases del campeonato</h2>
      <p>{item.format==='rr'?'Todos contra todos':'Eliminación simple'}</p>
      {item.scoring && <p>Mejor de {item.scoring.bestOf} sets · {item.scoring.gamesPerSet} juegos por set · Tie-break a {item.scoring.tieBreakPoints} puntos{item.scoring.bestOf>1?' · '+(item.scoring.decidingSet==='SUPER_TIEBREAK'?'Set decisivo: super tie-break':'Set decisivo completo'):''}{item.scoring.noAd?' · Sin ventaja':''}</p>}
      {item.description && <p className="ctq-public-preline">{item.description}</p>}
      {item.rules && <p className="ctq-public-preline">{item.rules}</p>}
      {item.prizes && <><h3>Premios</h3><p className="ctq-public-preline">{item.prizes}</p></>}
    </section>
    </div>
    </div>
  </>;
}
function Catalog({token,id}:{token:string|null;id?:string}) {
  const [rows,setRows]=useState<VisibleTournament[]>([]);
  const [mine,setMine]=useState<MemberEnrollment[]>([]);
  const [loading,setLoading]=useState(true);
  const [privateLoading,setPrivateLoading]=useState(!!token);
  const [error,setError]=useState('');
  const [privateError,setPrivateError]=useState('');
  const [version,setVersion]=useState(0);
  const [archive,setArchive]=useState(false);
  const [showMine,setShowMine]=useState(false);
  const [notice,setNotice]=useState('');
  const reload=(message?:string)=>{setNotice(message??'');setLoading(true); if(token)setPrivateLoading(true); setVersion(n=>n+1);};
  useEffect(()=>{
    const controller=new AbortController();
    setError('');setLoading(true);
    void (id?publicTournament(id,controller.signal).then(t=>[t]):publicTournaments(controller.signal)).then(items=>{if(!controller.signal.aborted)setRows(items);}).catch(e=>{if(!controller.signal.aborted){setRows([]);setError(tournamentError(e,'No se pudo consultar el campeonato.'));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[id,version]);
  useEffect(()=>{
    if(!token)return;
    const controller=new AbortController();
    setPrivateLoading(true);setPrivateError('');
    void myTournamentEnrollments(token,controller.signal).then(items=>{if(!controller.signal.aborted)setMine(items);}).catch(e=>{if(!controller.signal.aborted){setMine([]);setPrivateError(tournamentError(e,'No se pudo consultar tu inscripción.'));}}).finally(()=>{if(!controller.signal.aborted)setPrivateLoading(false);});
    return ()=>controller.abort();
  },[token,version]);
  const today=todayInChile();
  const visible=rows.filter(t=>archive ? !!t.endsAt && t.endsAt.slice(0,10)<today : !t.endsAt || t.endsAt.slice(0,10)>=today);
  return <main className="ctq-public-tournaments">
    {notice && <p role="status">{notice}</p>}
    {!id && <><header className="ctq-public-catalog-heading"><div><p>Club de Tenis Quintero</p><h1>{showMine ? 'Mis inscripciones' : 'Campeonatos'}</h1><p>{showMine ? 'Consulta tus inscripciones y el estado de cada pago.' : 'Encuentra tu próxima competición.'}</p></div></header>
      <nav aria-label="Filtrar campeonatos" className="ctq-public-filters"><button className="ctq-public-button" type="button" aria-pressed={!showMine && !archive} onClick={()=>{setShowMine(false);setArchive(false);}}>Vigentes</button><button className="ctq-public-button" type="button" aria-pressed={!showMine && archive} onClick={()=>{setShowMine(false);setArchive(true);}}>Anteriores</button>{token && <button className="ctq-public-button" type="button" aria-pressed={showMine} onClick={()=>setShowMine(true)}>Mis inscripciones</button>}</nav></>}
    {loading ? <p role="status">Consultando campeonatos…</p> : error ? <p role="alert">{error} <button className="ctq-public-button" type="button" onClick={()=>reload()}>Reintentar</button></p> :
      id ? rows[0] && <TournamentDetail item={rows[0]} token={token} rows={mine} privateLoading={privateLoading} privateError={privateError} reload={reload}/> :
      <>{privateError && <p role="alert">{privateError} <button className="ctq-public-button" type="button" onClick={()=>reload()}>Reintentar</button></p>}
        {showMine ? privateLoading ? <p role="status">Consultando tus inscripciones…</p> : !privateError && <div className="ctq-public-grid">{mine.length ? mine.map(entry => {
          const tournament = rows.find(item => item._id === entry.tournamentId);
          return <article key={entry.id} className="ctq-public-panel ctq-public-mine-card">
            <span className="ctq-public-personal-status">{enrollmentLabel(entry)}</span>
            <h2>{tournament?.title ?? 'Inscripción de campeonato'}</h2>
            <p>{entry.participants.map(player => player.name).join(', ')}</p>
            <div className="ctq-public-card-fee"><span>Valor inscripción</span><strong>{currency(entry.payment.amount)}</strong></div>
            {validTournamentReference(entry.publicReference) && <Link className="ctq-public-button ctq-public-primary" to={'/tournaments/return?reference='+encodeURIComponent(entry.publicReference)}>Ver estado de inscripción</Link>}
          </article>;
        }) : <p>No tienes inscripciones registradas.</p>}</div> : visible.length?<div className="ctq-public-grid">{visible.map(t=><TournamentCard key={t._id} item={t} entry={!privateLoading?enrollmentFor(mine,t._id):undefined}/>)}</div>:<p>No hay campeonatos {archive?'anteriores':'vigentes'} publicados.</p>}</>}
  </main>;
}

export default function MemberTournaments() {
  const {id}=useParams();
  const {token}=useAuth();
  return <Catalog key={(token ?? 'public')+':'+(id??'catalog')} token={token} id={id}/>;
}

function ReturnContent({token,reference}:{token:string;reference:string}) {
  const [entry,setEntry]=useState<MemberEnrollment|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  const [notice,setNotice]=useState('');
  const reload=(message?:string)=>{setNotice(message??'');setVersion(n=>n+1);};
  useEffect(()=>{
    if(!validTournamentReference(reference)){setError('Referencia de pago no válida.');setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    void myTournamentEnrollments(token,controller.signal).then(rows=>{
      if(controller.signal.aborted)return;
      const current=rows.find(row=>row.publicReference===reference);
      if(!current){setEntry(null);setError('No encontramos esta inscripción en tu cuenta.');return;}
      setEntry(current);
    }).catch(e=>{if(!controller.signal.aborted){setEntry(null);setError(tournamentError(e,'No se pudo consultar el pago.'));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[token,reference,version]);
  return <main className="ctq-public-tournaments"><h1>Estado de inscripción</h1>
    {notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">Consultando estado real del pago…</p> : error ? <p role="alert">{error} <button className="ctq-public-button" type="button" onClick={()=>reload()}>Reintentar</button></p> : entry && <><EnrollmentPanel entry={entry} token={token} onReload={reload}/><Link to={'/tournaments/'+entry.tournamentId}>Ver campeonato</Link></>}
    <p><Link to="/tournaments">Volver a campeonatos</Link></p>
  </main>;
}
export function TournamentPaymentReturn() {
  const {token}=useAuth();
  const [params]=useSearchParams();
  const reference=params.get('reference')??'';
  return token?<ReturnContent key={token+reference} token={token} reference={reference}/>:null;
}
