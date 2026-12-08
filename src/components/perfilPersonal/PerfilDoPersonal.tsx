import { ArrowLeft, ArrowRight, Check, ClipboardList, History, Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { minhasRodadas, novaRodada, salvarRespostas, type RodadaPerfil } from '../../nuvem/perfilPersonal'
import { ETAPAS, LETRAS, PERGUNTAS, TOTAL, etapaDa, percentual, primeiraEmAberto, respondidas, type Letra, type Respostas } from '../../perfilPersonal/perguntas'

type Modo = { tipo: 'intro' } | { tipo: 'responder'; numero: number } | { tipo: 'resumo'; rodada: RodadaPerfil } | { tipo: 'historico' }

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

/** Personal: questionário "Perfil do Personal" (16 perguntas em 5 etapas), salvo a cada escolha. */
export function PerfilDoPersonal({ meuId, onVoltar }: { meuId: string; onVoltar: () => void }) {
  const [rodadas, setRodadas] = useState<RodadaPerfil[] | null | undefined>(undefined)
  const [aberta, setAberta] = useState<RodadaPerfil | null>(null)
  const [modo, setModo] = useState<Modo>({ tipo: 'intro' })
  const [salvo, setSalvo] = useState<'salvo' | 'salvando' | 'erro' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const fila = useRef<Promise<unknown>>(Promise.resolve())

  async function carregar(abrir?: 'resumo') {
    const r = await minhasRodadas(meuId)
    setRodadas(r)
    if (!r) return
    const emAndamento = r.find((x) => !x.concluido_em) ?? null
    const concluida = r.find((x) => x.concluido_em) ?? null
    setAberta(emAndamento)
    if (abrir === 'resumo' && concluida) setModo({ tipo: 'resumo', rodada: concluida })
    else if (emAndamento) setModo({ tipo: 'responder', numero: primeiraEmAberto(emAndamento.respostas) })
    else if (concluida) setModo({ tipo: 'resumo', rodada: concluida })
    else setModo({ tipo: 'intro' })
  }

  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meuId])

  function ir(m: Modo) {
    setModo(m)
    window.scrollTo(0, 0)
  }

  async function comecar(copiar: Respostas = {}, numero?: number) {
    setErro(null)
    let rodada = aberta
    if (!rodada) {
      const r = await novaRodada(meuId, copiar)
      if (r.erro || !r.rodada) return setErro(r.erro ?? 'Não deu para começar. Tente de novo.')
      rodada = r.rodada
      setAberta(rodada)
    }
    ir({ tipo: 'responder', numero: numero ?? primeiraEmAberto(rodada.respostas) })
  }

  /** Guarda na hora, uma gravação depois da outra, para a última escolha sempre ganhar. */
  function guardar(respostas: Respostas, concluir = false) {
    if (!aberta) return Promise.resolve(null)
    setSalvo('salvando')
    const id = aberta.id
    const p = fila.current.then(() => salvarRespostas(id, respostas, concluir))
    fila.current = p.catch(() => null)
    return p.then((e) => {
      setSalvo(e ? 'erro' : 'salvo')
      if (e) setErro(e)
      return e
    })
  }

  function escolher(numero: number, letra: Letra) {
    if (!aberta) return
    const respostas = { ...aberta.respostas, [numero]: letra }
    setAberta({ ...aberta, respostas })
    setErro(null)
    guardar(respostas)
  }

  async function concluir() {
    if (!aberta) return
    const falta = primeiraEmAberto(aberta.respostas)
    if (respondidas(aberta.respostas) < TOTAL) return ir({ tipo: 'responder', numero: falta })
    const e = await guardar(aberta.respostas, true)
    if (!e) {
      await carregar('resumo')
      window.scrollTo(0, 0)
    }
  }

  const topo = (
    <header className="topo">
      <button className="voltar" onClick={onVoltar}>
        ← Início
      </button>
    </header>
  )

  if (rodadas === undefined)
    return (
      <div className="tela">
        {topo}
        <p className="carregando">Carregando…</p>
      </div>
    )

  if (rodadas === null)
    return (
      <div className="tela">
        {topo}
        <h1>Perfil do Personal</h1>
        <p className="mensagem erro">O questionário ainda não está liberado no banco de dados. Avise o suporte do FormaCerta.</p>
      </div>
    )

  const concluidas = rodadas.filter((r) => r.concluido_em)

  if (modo.tipo === 'responder' && aberta) {
    const pergunta = PERGUNTAS.find((p) => p.numero === modo.numero) ?? PERGUNTAS[0]
    const etapa = etapaDa(pergunta.numero)
    const escolhida = aberta.respostas[pergunta.numero]
    const pct = percentual(aberta.respostas)
    const ultima = pergunta.numero === TOTAL
    return (
      <div className="tela perfil-personal">
        {topo}
        <span className="etiqueta">
          <ClipboardList size={14} /> Perfil do Personal · Etapa {etapa.numero} de {ETAPAS.length}
        </span>
        <h2 className="pp-etapa">{etapa.titulo}</h2>

        <div className="pp-andamento">
          <span>
            Pergunta {pergunta.numero} de {TOTAL}
          </span>
          <span className="verde">{pct}% concluído</span>
        </div>
        <div className="pp-barra" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${pct}%` }} />
        </div>

        <section className="cartao">
          <h1 className="pp-pergunta">{pergunta.texto}</h1>
          <div className="opcoes">
            {LETRAS.map((l) => (
              <button key={l} className={`opcao pp-opcao ${escolhida === l ? 'ativo' : ''}`} aria-pressed={escolhida === l} onClick={() => escolher(pergunta.numero, l)}>
                <b className="pp-letra">{escolhida === l ? <Check size={16} /> : l}</b>
                <strong>{pergunta.alternativas[l]}</strong>
              </button>
            ))}
          </div>
        </section>

        <p className="dica-sec pp-salvo">
          {salvo === 'salvando' ? 'Salvando…' : salvo === 'salvo' ? '✓ Resposta salva' : salvo === 'erro' ? 'Não salvou. Confira a internet e escolha de novo.' : 'Suas respostas são salvas sozinhas.'}
        </p>
        {erro && <p className="mensagem erro">{erro}</p>}

        <div className="acoes-linha">
          <button className="botao-sec" disabled={pergunta.numero === 1} onClick={() => ir({ tipo: 'responder', numero: pergunta.numero - 1 })}>
            <ArrowLeft size={16} /> Voltar
          </button>
          {ultima ? (
            <button className="botao" disabled={!escolhida} onClick={concluir}>
              Concluir <Check size={16} />
            </button>
          ) : (
            <button className="botao" disabled={!escolhida} onClick={() => ir({ tipo: 'responder', numero: pergunta.numero + 1 })}>
              Próxima <ArrowRight size={16} />
            </button>
          )}
        </div>
        {concluidas.length > 0 && (
          <button className="link" onClick={() => ir({ tipo: 'resumo', rodada: concluidas[0] })}>
            Ver minhas últimas respostas concluídas
          </button>
        )}
      </div>
    )
  }

  if (modo.tipo === 'resumo') {
    const r = modo.rodada
    const atual = r.id === concluidas[0]?.id
    return (
      <div className="tela perfil-personal">
        {topo}
        <span className="etiqueta">
          <ClipboardList size={14} /> Perfil do Personal
        </span>
        <h1>{atual ? 'Suas respostas' : `Respostas de ${data(r.concluido_em ?? r.criado_em)}`}</h1>
        <p className="dica-sec">
          {r.concluido_em ? `Concluído em ${data(r.concluido_em)}.` : 'Em andamento.'} {atual && 'Toque numa pergunta para mudar a resposta.'}
        </p>
        {aberta && (
          <section className="cartao aviso-plano">
            <p>Você tem uma edição em andamento ({percentual(aberta.respostas)}%).</p>
            <button className="botao" onClick={() => comecar()}>
              Continuar editando
            </button>
          </section>
        )}
        {ETAPAS.map((e) => (
          <section className="cartao" key={e.numero}>
            <h2>
              Etapa {e.numero} · {e.titulo}
            </h2>
            <ul className="pp-resumo">
              {e.perguntas.map((p) => {
                const l = r.respostas[p.numero]
                const conteudo = (
                  <>
                    <small className="dica-sec">
                      {p.numero}. {p.texto}
                    </small>
                    <span>{l ? `${l}) ${p.alternativas[l]}` : 'Sem resposta'}</span>
                  </>
                )
                return (
                  <li key={p.numero}>
                    {atual && !aberta ? (
                      <button onClick={() => comecar(r.respostas, p.numero)}>{conteudo}</button>
                    ) : (
                      <div>{conteudo}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <div className="acoes-linha">
          {atual && !aberta && (
            <button className="botao" onClick={() => comecar(r.respostas, 1)}>
              <Pencil size={16} /> Editar respostas
            </button>
          )}
          {!atual && (
            <button className="botao" onClick={() => ir({ tipo: 'resumo', rodada: concluidas[0] })}>
              Ver as respostas atuais
            </button>
          )}
          {concluidas.length > 1 && (
            <button className="botao-sec" onClick={() => ir({ tipo: 'historico' })}>
              <History size={16} /> Respostas anteriores ({concluidas.length - 1})
            </button>
          )}
        </div>
      </div>
    )
  }

  if (modo.tipo === 'historico')
    return (
      <div className="tela perfil-personal">
        {topo}
        <h1>Histórico de respostas</h1>
        <p className="dica-sec">Cada vez que você edita e conclui, a versão anterior fica guardada aqui.</p>
        <ul className="historico">
          {concluidas.map((r, i) => (
            <li key={r.id}>
              <button onClick={() => ir({ tipo: 'resumo', rodada: r })}>
                <span>
                  {data(r.concluido_em!)} {i === 0 && '· atual'}
                </span>
                <span className="nota">{respondidas(r.respostas)}/{TOTAL}</span>
              </button>
            </li>
          ))}
        </ul>
        <button className="botao-sec" onClick={() => ir({ tipo: 'resumo', rodada: concluidas[0] })}>
          Voltar às respostas atuais
        </button>
      </div>
    )

  return (
    <div className="tela perfil-personal">
      {topo}
      <section className="cartao destaque">
        <span className="etiqueta">
          <ClipboardList size={14} /> Perfil do Personal
        </span>
        <h1>Conte como é a sua rotina</h1>
        <p className="dica">
          São {TOTAL} perguntas rápidas em {ETAPAS.length} etapas, todas de múltipla escolha. Leva uns 3 minutos. Com as suas respostas o FormaCerta entende o que mais
          ajuda no seu trabalho.
        </p>
        <ul className="pp-etapas">
          {ETAPAS.map((e) => (
            <li key={e.numero}>
              <b>{e.numero}</b> {e.titulo}
            </li>
          ))}
        </ul>
        <p className="dica-sec">Pode parar quando quiser: cada resposta fica salva e você continua de onde parou.</p>
        {erro && <p className="mensagem erro">{erro}</p>}
        <button className="botao grande" onClick={() => comecar()}>
          Começar <ArrowRight size={20} />
        </button>
      </section>
    </div>
  )
}
