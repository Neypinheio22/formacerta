import { useEffect, useMemo, useState } from 'react'
import { todasRodadas, type RodadaPerfil } from '../../nuvem/perfilPersonal'
import { ETAPAS, LETRAS, PERGUNTAS, TOTAL, leitura, percentual } from '../../perfilPersonal/perguntas'

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

/** Administrador: respostas do questionário Perfil do Personal, por personal e no total. */
export function AdminPerfilPersonal({ nomePorId }: { nomePorId: Map<string, string> }) {
  const [rodadas, setRodadas] = useState<RodadaPerfil[] | null | undefined>(undefined)
  const [ver, setVer] = useState<'personais' | 'total'>('personais')
  const [aberto, setAberto] = useState<string | null>(null)
  const [busca, setBusca] = useState('')

  useEffect(() => {
    todasRodadas().then(setRodadas)
  }, [])

  // Por personal: a rodada que vale (a última concluída; se nunca concluiu, a em andamento) e o histórico.
  const porPersonal = useMemo(() => {
    const m = new Map<string, RodadaPerfil[]>()
    for (const r of rodadas ?? []) m.set(r.profissional_id, [...(m.get(r.profissional_id) ?? []), r])
    return [...m.entries()]
      .map(([id, lista]) => {
        const ordem = [...lista].sort((a, b) => b.criado_em.localeCompare(a.criado_em))
        const concluidas = ordem.filter((r) => r.concluido_em)
        return { id, nome: nomePorId.get(id) ?? 'Personal', atual: concluidas[0] ?? ordem[0], concluidas, emAndamento: ordem.find((r) => !r.concluido_em) }
      })
      .sort((a, b) => b.atual.atualizado_em.localeCompare(a.atual.atualizado_em))
  }, [rodadas, nomePorId])

  if (rodadas === undefined) return <p className="carregando">Carregando…</p>
  if (rodadas === null) return <p className="mensagem erro">A tabela do Perfil do Personal ainda não foi criada no banco.</p>

  const concluiram = porPersonal.filter((p) => p.concluidas.length > 0)
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const lista = termo ? porPersonal.filter((p) => p.nome.toLocaleLowerCase('pt-BR').includes(termo)) : porPersonal

  return (
    <>
      <div className="numeros">
        <div>
          <strong>{concluiram.length}</strong> concluíram
        </div>
        <div>
          <strong>{porPersonal.length - concluiram.length}</strong> em andamento
        </div>
      </div>

      <div className="escolha">
        <button className={ver === 'personais' ? 'ativo' : ''} onClick={() => setVer('personais')}>
          Por personal
        </button>
        <button className={ver === 'total' ? 'ativo' : ''} onClick={() => setVer('total')}>
          Resumo geral
        </button>
      </div>

      {porPersonal.length === 0 && <p className="dica-sec">Nenhum personal respondeu ainda. O convite aparece na tela inicial de cada personal.</p>}

      {ver === 'total' && concluiram.length > 0 && (
        <>
          <p className="dica-sec">Conta só a resposta mais recente de quem concluiu ({concluiram.length}).</p>
          {ETAPAS.map((e) => (
            <section className="cartao" key={e.numero}>
              <h2>
                Etapa {e.numero} · {e.titulo}
              </h2>
              {e.perguntas.map((p) => (
                <div className="pp-total" key={p.numero}>
                  <p>
                    <b>{p.numero}.</b> {p.texto}
                  </p>
                  {LETRAS.map((l) => {
                    const n = concluiram.filter((x) => x.atual.respostas[p.numero] === l).length
                    const pct = Math.round((n / concluiram.length) * 100)
                    return (
                      <div className="pp-total-linha" key={l}>
                        <span>
                          {l}) {p.alternativas[l]}
                        </span>
                        <span className="pp-total-barra">
                          <span style={{ width: `${pct}%` }} />
                        </span>
                        <span className="nota">
                          {n} · {pct}%
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </section>
          ))}
        </>
      )}

      {ver === 'personais' && (
        <>
          {porPersonal.length > 3 && (
            <label className="campo">
              <input placeholder="Buscar personal pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
          )}
          {lista.map((p) => {
            const r = p.atual
            const sinais = leitura(r.respostas)
            return (
              <section className="cartao pessoa" key={p.id}>
                <div className="pessoa-topo">
                  <div>
                    <h3>{p.nome}</h3>
                    <p className="dica-sec">
                      {r.concluido_em ? `Concluiu em ${data(r.concluido_em)}` : `Em andamento · ${percentual(r.respostas)}%`}
                      {p.concluidas.length > 1 && ` · ${p.concluidas.length} versões`}
                      {p.emAndamento && r.concluido_em && ' · editando agora'}
                    </p>
                  </div>
                  <span className={`chip ${r.concluido_em ? 'chip-ok' : 'chip-atencao'}`}>{r.concluido_em ? 'Concluído' : `${percentual(r.respostas)}%`}</span>
                </div>
                {sinais.length > 0 && (
                  <div className="pp-sinais">
                    {sinais.map((s) => (
                      <span key={s.texto} className={`chip ${s.tipo === 'ok' ? 'chip-ok' : s.tipo === 'atencao' ? 'chip-atencao' : 'chip-neutro'}`}>
                        {s.texto}
                      </span>
                    ))}
                  </div>
                )}
                <button className="botao-sec" onClick={() => setAberto(aberto === p.id ? null : p.id)}>
                  {aberto === p.id ? 'Fechar respostas' : 'Ver respostas'}
                </button>
                {aberto === p.id && <RespostasDoPersonal concluidas={p.concluidas} atual={r} />}
              </section>
            )
          })}
        </>
      )}
    </>
  )
}

function RespostasDoPersonal({ atual, concluidas }: { atual: RodadaPerfil; concluidas: RodadaPerfil[] }) {
  const [rodada, setRodada] = useState(atual)
  const anterior = concluidas[concluidas.findIndex((r) => r.id === rodada.id) + 1]
  return (
    <div className="pp-detalhe">
      {concluidas.length > 1 && (
        <label className="campo">
          <span>Versão</span>
          <select value={rodada.id} onChange={(e) => setRodada(concluidas.find((r) => r.id === e.target.value) ?? atual)}>
            {concluidas.map((r, i) => (
              <option key={r.id} value={r.id}>
                {data(r.concluido_em!)}
                {i === 0 ? ' (atual)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="pp-resumo">
        {PERGUNTAS.map((p) => {
          const l = rodada.respostas[p.numero]
          const mudou = anterior && anterior.respostas[p.numero] && anterior.respostas[p.numero] !== l
          return (
            <li key={p.numero}>
              <div>
                <small className="dica-sec">
                  {p.numero}. {p.texto}
                </small>
                <span>
                  {l ? `${l}) ${p.alternativas[l]}` : 'Sem resposta'}
                  {mudou && <em className="pp-mudou"> · antes: {anterior.respostas[p.numero]}</em>}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="dica-sec">
        {Object.keys(rodada.respostas).length}/{TOTAL} respondidas.
      </p>
    </div>
  )
}
