import { useEffect, useRef } from 'react';
import AppLoader from '../../../components/AppLoader';

export default function TournamentLoadingModal({ message }: { message: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (message && !dialog.open) dialog.showModal();
    if (!message && dialog.open) dialog.close();
  }, [message]);
  return <dialog ref={ref} className="ctq-tournament-loading" aria-label={message ?? 'Procesando'} onCancel={event => event.preventDefault()}>
    <AppLoader size="2x" text={message ?? ''} />
  </dialog>;
}
