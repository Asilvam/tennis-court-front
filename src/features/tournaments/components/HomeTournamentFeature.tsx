import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dateLabel, highlightTournament, modalityLabel, registrationLabel, registrationState, type VisibleTournament } from '../domain/memberTournaments';
import { posterUrl, publicTournaments } from '../services/memberTournamentsApi';
import '../styles/MemberTournaments.css';

export default function HomeTournamentFeature() {
  const [next,setNext]=useState<VisibleTournament>();
  const [posterFailed,setPosterFailed]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void publicTournaments(controller.signal).then(rows=>{if(!controller.signal.aborted)setNext(highlightTournament(rows));}).catch(()=>{ /* The club homepage remains available if the tournament service is unavailable. */ });
    return ()=>controller.abort();
  },[]);
  if(!next)return null;
  return <article className="ctq-home-tournament">
    <img src={next.hasPoster&&!posterFailed?posterUrl(next._id):'/images/logo_circ_ctq.jpeg'} onError={()=>setPosterFailed(true)} alt={next.hasPoster&&!posterFailed?'Afiche de '+next.title:'Club de Tenis Quintero'}/>
    <div><span className="ctq-public-status">{registrationLabel(registrationState(next))}</span>
      <h2>{next.title}</h2>
      <p>{modalityLabel(next.modality)} · {next.category} · {dateLabel(next.startsAt)} — {dateLabel(next.endsAt)}</p>
      <Link className="ctq-public-button ctq-public-primary" to={'/tournaments/'+next._id}>Ver campeonato</Link>
    </div>
  </article>;
}
