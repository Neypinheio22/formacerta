// Explicit guarantee actions use the verified user's session on the Edge endpoint.
import { supabase } from './cliente'
export type OfertaGarantia = { oferta: string; termos: string; preco: number; periodo: string }
export type StatusGarantia = { pagamento_id: string; forma: 'pix' | 'cartao'; contrato: { garantia_ate: string; valor: number } | null;
  estorno: { estado: string; solicitado_em: string } | null; confirmado: { confirmado_em: string; valor: number; revisao_acesso: boolean } | null }
export async function garantia<T>(body: Record<string,unknown>): Promise<{ resultado: T | null; erro: boolean }> {
  const { data,error } = await supabase.functions.invoke('mercado-pago',{ body })
  return { resultado: error ? null : (data?.resultado ?? null) as T | null, erro: !!error }
}
export function estadoGarantia(s: StatusGarantia) {
  if (s.confirmado) return s.confirmado.revisao_acesso ? 'Estorno integral confirmado pelo Mercado Pago. A equipe está conferindo seu acesso.' : 'Estorno integral confirmado pelo Mercado Pago.'
  if (s.estorno?.estado === 'revisao') return 'Solicitação em conferência pela equipe. O estorno ainda não foi confirmado.'
  if (s.estorno?.estado === 'processando' || s.estorno?.estado === 'solicitado') return 'Solicitação recebida. Estorno ainda não confirmado.'
  if (s.estorno?.estado === 'confirmado') return 'Aguardando conferência do registro de estorno.'
  return s.contrato ? 'Pagamento confirmado. Garantia vigente até o prazo indicado.' : 'Aguardando confirmação do pagamento.'
}
