import { ClipboardList, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { emReais, listarCatalogo, listarServicos, type Servico } from '../../nuvem/planos'
import { listarProfissionais } from '../../nuvem/profissionais'

export function TelaPersonal({ onBuscar, onAvaliacoes }: { onBuscar: () => void; onAvaliacoes: () => void }) {
  return (
    <div className="tela tela-personal">
      <header className="personal-capa">
        <h1>Personal</h1>
      </header>
      <section className="cartao destaque">
        <h2>Quer falar com um personal?</h2>
        <button className="botao grande" onClick={onBuscar}><Search size={18} /> Buscar personal</button>
      </section>
      <section className="cartao destaque">
        <h2>Quer contratar uma avaliação?</h2>
        <button className="botao grande" onClick={onAvaliacoes}><ClipboardList size={18} /> Ver avaliações</button>
      </section>
    </div>
  )
}

type Avaliacao = { servico: Servico; profissional: string | undefined }

export function AvaliacoesParaContratar({ profissionalId, onVoltar, onPagar }: {
  profissionalId?: string | null
  onVoltar: () => void
  onPagar: (servico: Servico) => void
}) {
  const [avaliacoes, setAvaliacoes] = useState<Avaliacao[] | null>(null)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let vivo = true
    Promise.all([listarServicos(), listarCatalogo(), listarProfissionais()]).then(([servicos, catalogo, profissionais]) => {
      if (!vivo) return
      const itens = new Set(catalogo.filter((item) => item.grupo === 'avaliacao').map((item) => item.id))
      const nomes = new Map(profissionais.lista.map((p) => [p.id, p.nome]))
      setAvaliacoes(servicos
        .filter((s) => s.ativo && !s.mensal && (!s.catalogo_id || itens.has(s.catalogo_id)))
        .map((servico) => ({ servico, profissional: nomes.get(servico.profissional_id) })))
    }, () => { if (vivo) setErro(true) })
    return () => { vivo = false }
  }, [])

  return (
    <div className="tela">
      <header className="topo"><button className="voltar" onClick={onVoltar}>← Personal</button></header>
      <h1>Contratar avaliação</h1>
      {erro && <p className="mensagem erro" role="alert">Não deu para carregar as avaliações. Volte e tente novamente.</p>}
      {!erro && !avaliacoes && <p className="carregando" role="status">Carregando avaliações…</p>}
      {avaliacoes?.length === 0 && <p className="dica-sec">Nenhuma avaliação disponível no momento.</p>}
      {avaliacoes?.map(({ servico, profissional }) => (
        <section key={servico.id} className="cartao destaque">
          <h2>{servico.nome}</h2>
          {(profissional || servico.profissional_id === profissionalId) && (
            <p className="dica-sec">{profissional ?? 'Seu personal'}</p>
          )}
          {servico.descricao && <p className="dica">{servico.descricao}</p>}
          <button className="botao grande" onClick={() => onPagar(servico)}>Contratar · {emReais(servico.preco)}</button>
        </section>
      ))}
    </div>
  )
}
