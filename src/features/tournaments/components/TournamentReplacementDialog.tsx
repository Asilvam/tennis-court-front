import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faUserPen, faXmark } from '@fortawesome/free-solid-svg-icons';
import { formatDisplayName, renamePlayer, replacePlayer, type Player } from '../domain/tournamentDraw';
import type { Draft } from '../types';
import TournamentNameDialog from './TournamentNameDialog';

export type Replacement = { mode: 'rename' | 'alternate'; index: number; player: Player; reason: string };

export default function TournamentReplacementDialog({ draft, initial, played, save, close }: { draft: Draft; initial: Replacement; played: ReadonlySet<number | null | undefined>; save: (next: Draft) => void; close: () => void }) {
  const [replacement, setReplacement] = useState(initial);
  const [replacementError, setReplacementError] = useState('');
  const replacementDialog = useRef<HTMLDialogElement>(null);
  const replacementName = useRef<HTMLInputElement>(null);
  useEffect(() => { replacementDialog.current?.showModal(); }, []);
  return <>
      {replacement?.mode === 'rename' && <TournamentNameDialog title="Editar nombre del jugador" initial={draft.slots[replacement.index].name}
        close={() => close()} save={name => {
          if (!draft.drawn || played.has(replacement.index)) throw Error('No se puede editar un participante que ya disputó un partido.');
          save({ ...draft, slots: renamePlayer(draft.slots, replacement.index, name) }); close();
        }} />}
      {replacement.mode === 'alternate' && <dialog ref={replacementDialog} className="modal-container ctq-tournaments-replacement" aria-labelledby="ctq-replacement-title"
        onClose={() => close()}>
      <form onSubmit={event => {
        event.preventDefault();
        try {
          const { index, player, reason } = replacement;
          if (!draft.drawn || draft.doubles || draft.teamFormat) throw Error('El reemplazo individual requiere un cuadro de singles sorteado.');
          const kind = 'Alterno';
          if (!reason.trim()) throw Error('Indica el motivo del reemplazo.');
          const slots = replacePlayer(draft.slots, index, { ...player, name: formatDisplayName(player.name), category: draft.category ?? draft.slots[index].category }, kind, false, played.has(index));
          save({ ...draft, slots, changes: [...draft.changes, { slot: index + 1, kind, outgoing: draft.slots[index].name, incoming: slots[index].name, reason: reason.trim() }] });
          replacementDialog.current?.close();
        } catch (error) {
          setReplacementError(error instanceof Error ? error.message : 'No se pudo guardar el reemplazo.');
        }
      }}>
        <header className="modal-header-modern">
          <div className="header-title"><FontAwesomeIcon icon={faUserPen} />
            <h3 id="ctq-replacement-title">Reemplazar a {draft.slots[replacement.index].name}</h3>
          </div>
          <button type="button" className="close-button" aria-label="Cerrar" onClick={() => replacementDialog.current?.close()}><FontAwesomeIcon icon={faXmark} /></button>
        </header>
        <div className="modal-body-modern ctq-tournaments-fields">
          <p className="ctq-replacement-note">El alterno ocupará la misma posición del cuadro, conservando su siembra. La inscripción original y el motivo del cambio quedarán registrados.</p>
          <label>Nombre del alterno<input ref={replacementName} autoFocus required value={replacement.player.name} onChange={event => setReplacement({ ...replacement, player: { ...replacement.player, name: event.target.value } })} /></label>
          {replacement.mode === 'alternate' && <label>Motivo del reemplazo<input required value={replacement.reason} onChange={event => setReplacement({ ...replacement, reason: event.target.value })} /></label>}
          {replacementError && <p className="ctq-replacement-error" role="alert">{replacementError}</p>}
        </div>
        <div className="modal-footer-modern">
          <button type="button" onClick={() => replacementDialog.current?.close()}>Cancelar</button>
          <button type="submit" className="ap-primary"><FontAwesomeIcon icon={faCheck} /> Confirmar reemplazo</button>
        </div>
      </form></dialog>}
  </>;
}
