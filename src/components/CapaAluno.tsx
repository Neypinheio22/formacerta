import type { Ficha } from '../nuvem/fichas'

export function CapaAluno({ tipo, sexo }: { tipo: 'treino' | 'avaliacao'; sexo?: Ficha['sexo'] }) {
  const foto = sexo === 'feminino' || sexo === 'masculino' ? `${tipo}-${sexo}` : 'capa-neutra'
  return <img className={foto === 'capa-neutra' ? 'capa-aluno-foto capa-aluno-neutra' : 'capa-aluno-foto'} src={`/aluno/${foto}.webp`} alt="" aria-hidden="true" />
}
