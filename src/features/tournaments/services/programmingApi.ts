import axios from 'axios';
import { getTokenFromLocalStorage } from '../../../utils/tokenUtils';
import { savedPlans, type Programming } from '../domain/mastersSchedule';

export type ProgrammingCatalog = { revision: number; plans: Programming[] };
const endpoint = () => `${import.meta.env.VITE_API_URL}/tournaments/admin/programming-drafts`;
const headers = () => ({ Authorization: `Bearer ${getTokenFromLocalStorage()}` });
function checked(data: ProgrammingCatalog): ProgrammingCatalog {
  if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.plans))
    throw Error('No se confirmó el estado de programación del servidor.');
  return data;
}
export async function loadProgrammingCatalog(signal?: AbortSignal) {
  const { data } = await axios.get<ProgrammingCatalog>(endpoint(), { headers: headers(), signal });
  return checked(data);
}
export async function saveProgrammingCatalog(revision: number, plans: Programming[]) {
  try {
    const { data } = await axios.put<ProgrammingCatalog>(endpoint(), { revision, plans: savedPlans(plans) }, { headers: headers() });
    const next = checked(data);
    if (next.revision !== revision + 1) throw Error('No se confirmó el guardado.');
    return next;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    throw Error(typeof message === 'string' ? message : 'No se confirmó el guardado. Consulta la programación del servidor antes de reintentar.');
  }
}
