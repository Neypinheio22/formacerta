import { supabase } from './cliente'
import { erroAmigavel } from './conta'
import { limpar, type Respostas } from '../perfilPersonal/perguntas'

/** Uma rodada do questionário Perfil do Personal. concluido_em vazio = em andamento. */
export type RodadaPerfil = {
  id: string
  profissional_id: string
  respostas: Respostas
  concluido_em: string | null
  criado_em: string
  atualizado_em: string
}

const CAMPOS = 'id, profissional_id, respostas, concluido_em, criado_em, atualizado_em'

function montar(l: Record<string, unknown>): RodadaPerfil {
  return { ...(l as RodadaPerfil), respostas: limpar(l.respostas) }
}

/** Todas as rodadas do personal, da mais nova para a mais antiga. `null` = tabela ainda não criada. */
export async function minhasRodadas(meuId: string): Promise<RodadaPerfil[] | null> {
  const { data, error } = await supabase.from('perfil_personal').select(CAMPOS).eq('profissional_id', meuId).order('criado_em', { ascending: false })
  if (error) return null
  return (data ?? []).map(montar)
}

/** Abre uma rodada nova (vazia ou copiando as respostas da última concluída, para editar). */
export async function novaRodada(meuId: string, respostas: Respostas = {}): Promise<{ rodada: RodadaPerfil | null; erro: string | null }> {
  const { data, error } = await supabase.from('perfil_personal').insert({ profissional_id: meuId, respostas }).select(CAMPOS).single()
  if (error) return { rodada: null, erro: erroAmigavel(error) }
  return { rodada: montar(data), erro: null }
}

/** Salva as respostas da rodada em andamento (chamado a cada escolha). */
export async function salvarRespostas(id: string, respostas: Respostas, concluir = false): Promise<string | null> {
  const agora = new Date().toISOString()
  const { error } = await supabase
    .from('perfil_personal')
    .update({ respostas, atualizado_em: agora, ...(concluir ? { concluido_em: agora } : {}) })
    .eq('id', id)
  return error ? erroAmigavel(error) : null
}

/** Administrador: todas as rodadas de todos os personais. `null` = tabela ainda não criada. */
export async function todasRodadas(): Promise<RodadaPerfil[] | null> {
  const { data, error } = await supabase.from('perfil_personal').select(CAMPOS).order('atualizado_em', { ascending: false }).limit(2000)
  if (error) return null
  return (data ?? []).map(montar)
}
