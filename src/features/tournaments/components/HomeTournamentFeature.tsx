import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dateLabel, highlightTournament, modalityLabel, categoryLabel, registrationLabel, registrationState, type VisibleTournament } from '../domain/memberTournaments';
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
  return <Link className="ctq-home-tournament ctq-home-tournament-link" to={'/tournaments/'+next._id}>
    {next.hasPoster&&!posterFailed && <img src={posterUrl(next._id)} onError={()=>setPosterFailed(true)} alt={'Afiche de '+next.title}/>}
    <div className="ctq-home-tournament-copy">
      <span className="ctq-public-status">{registrationLabel(registrationState(next))}</span>
      <h2>{next.title}</h2>
      <p>{modalityLabel(next.modality)} · {categoryLabel(next.category)} · {dateLabel(next.startsAt)} — {dateLabel(next.endsAt)}</p>
    </div>
    <span className="ctq-public-forward" aria-hidden="true">›</span>
  </Link>;
}
