import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function TournamentPosterEditor({id,published,hasPoster,disabled,upload}:{id:string;published:boolean;hasPoster:boolean;disabled:boolean;upload:(file:File)=>Promise<void>}) {
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!file){setPreview('');return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <section className="ctq-detail-info ctq-poster-editor" aria-label="Afiche del campeonato">
    <h4>Afiche del campeonato</h4>
    <p>{hasPoster?'Afiche cargado.':'Sin afiche: se mostrará el logo del club.'} Usa una imagen con el logo oficial del CTQ (JPG, PNG o WebP, máximo 5 MB).</p>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(!file||busy||disabled)return;
      setBusy(true);setError('');setMessage('');
      try{await upload(file);setFile(null);setMessage('Afiche guardado.');}
      catch(e){setError(e instanceof Error?e.message:'No se confirmó la carga del afiche.');}
      finally{setBusy(false);}
    }}>
      <input type="file" aria-label="Seleccionar afiche" accept="image/jpeg,image/png,image/webp" disabled={busy||disabled} onChange={event=>{
        const selected=event.target.files?.[0];setMessage('');setError('');
        if(!selected){setFile(null);return;}
        if(!['image/jpeg','image/png','image/webp'].includes(selected.type)||selected.size>5*1024*1024||!selected.size){setError('Selecciona un JPG, PNG o WebP válido de hasta 5 MB.');setFile(null);event.target.value='';return;}
        setFile(selected);
      }}/>
      {preview && <img className="ctq-poster-preview" src={preview} alt="Vista previa del afiche"/>}
      <button type="submit" disabled={busy||disabled||!file}>{busy?'Subiendo…':hasPoster?'Reemplazar afiche':'Subir afiche'}</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {published && <Link to={'/tournaments/'+id}>Ver campeonato publicado</Link>}
  </section>;
}
