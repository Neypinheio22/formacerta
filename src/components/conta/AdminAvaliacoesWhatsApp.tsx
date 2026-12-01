import { useEffect, useState } from 'react'
import { supabase } from '../../nuvem/cliente'
import { AvaliacaoWhatsApp } from './AvaliacaoWhatsApp'

type Situacao = 'convite' | 'recebida' | 'expirado'
type AvaliacaoPainel = {
  conversa_id: string
  nome: string
  telefone: string
  objetivo: string | null
  enviado_em: string | null
  expira_em: string
  situacao: Situacao
}

const SITUACOES: Record<Situacao, string> = {
  convite: 'Aguardando fotos',
  recebida: 'Avaliação recebida',
  expirado: 'Convite expirado',
}
const data = (valor: string) => new Date(valor).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})
const normalizar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
const telefoneFormatado = (valor: string) => valor.startsWith('55') && valor.length >= 12
  ? `(${valor.slice(2, 4)}) ${valor.slice(4, -4)}-${valor.slice(-4)}`
  : valor

export function AdminAvaliacoesWhatsApp({ onConversa }: { onConversa: (id: string) => void }) {
  const [lista, setLista] = useState<AvaliacaoPainel[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState<'todas' | Situacao>('todas')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)

  async function carregar() {
    setCarregando(true)
    setErro('')
    try {
      const { data: registros, error } = await supabase.rpc('avaliacoes_whatsapp_painel')
      if (error) {
        setErro('Não foi possível carregar as avaliações. Tente atualizar a lista.')
        return
      }
      setLista((registros ?? []) as AvaliacaoPainel[])
    } catch {
      setErro('Não foi possível conectar. Verifique a internet e tente novamente.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => { void carregar() }, [])

  const termo = normalizar(busca.trim())
  const numero = busca.replace(/\D/g, '')
  const visiveis = lista.filter((a) =>
    (filtro === 'todas' || filtro === a.situacao) &&
    (!termo || normalizar(a.nome).includes(termo) || (numero.length > 0 && a.telefone.includes(numero))),
  )

  return (
    <section className="admin-whatsapp">
      <div className="acoes-linha">
        <h2>Avaliações do WhatsApp</h2>
        <button className="botao-sec" onClick={() => void carregar()} disabled={carregando}>
          {carregando ? 'Atualizando…' : 'Atualizar lista'}
        </button>
      </div>
      <p className="dica-sec">Acompanhe quem recebeu o convite e quem enviou as quatro fotos para revisão.</p>
      <div className="numeros">
        <div><strong>{lista.length}</strong> convites registrados</div>
        <div><strong>{lista.filter((a) => a.situacao === 'recebida').length}</strong> avaliações recebidas</div>
        <div><strong>{lista.filter((a) => a.situacao === 'convite').length}</strong> aguardando fotos</div>
      </div>
      <label className="campo">Buscar por nome ou telefone
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <div className="filtros-etiquetas" role="group" aria-label="Filtrar avaliações do WhatsApp">
        <button className={`filtro ${filtro === 'todas' ? 'ativo' : ''}`} onClick={() => setFiltro('todas')}>Todas</button>
        {(Object.keys(SITUACOES) as Situacao[]).map((situacao) => (
          <button key={situacao} className={`filtro ${filtro === situacao ? 'ativo' : ''}`} onClick={() => setFiltro(situacao)}>
            {SITUACOES[situacao]} · {lista.filter((a) => a.situacao === situacao).length}
          </button>
        ))}
      </div>
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
      {!carregando && !erro && visiveis.length === 0 && <p className="dica-sec">
        {lista.length === 0 ? 'Os convites enviados pelo robô aparecerão aqui.' : 'Nenhum contato encontrado com esses filtros.'}
      </p>}
      {visiveis.map((a) => (
        <article className="cartao pessoa" key={a.conversa_id}>
          <div className="pessoa-topo">
            <div>
              <h3>{a.nome}</h3>
              <p className="dica-sec">{telefoneFormatado(a.telefone)}</p>
            </div>
            <span className={`chip ${a.situacao === 'recebida' ? 'chip-ok' : 'chip-neutro'}`}>{SITUACOES[a.situacao]}</span>
          </div>
          {a.objetivo && <p>{a.objetivo}</p>}
          <p className="dica-sec">{a.enviado_em
            ? `Recebida em ${data(a.enviado_em)}`
            : `${a.situacao === 'expirado' ? 'Convite expirou em' : 'Convite válido até'} ${data(a.expira_em)}`}</p>
          <div className="acoes-linha">
            {a.situacao === 'recebida' && <button className="botao" onClick={() => setAberta(aberta === a.conversa_id ? null : a.conversa_id)}>
              {aberta === a.conversa_id ? 'Fechar avaliação' : 'Ver fotos e relatório'}
            </button>}
            <button className="botao-sec" onClick={() => onConversa(a.conversa_id)}>Abrir conversa</button>
          </div>
          {aberta === a.conversa_id && a.situacao === 'recebida' &&
            <AvaliacaoWhatsApp conversaId={a.conversa_id} recebida aberta />}
        </article>
      ))}
    </section>
  )
}
