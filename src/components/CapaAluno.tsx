import type { Ficha } from '../nuvem/fichas'

export function CapaAluno({ tipo, sexo }: { tipo: 'treino' | 'avaliacao'; sexo?: Ficha['sexo'] }) {
  if (sexo !== 'feminino' && sexo !== 'masculino') return null
  return <img className="capa-aluno-foto" src={`/aluno/${tipo}-${sexo}.webp`} alt="" aria-hidden="true" />
}
