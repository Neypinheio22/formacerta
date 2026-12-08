import { fichasSemAcesso } from '../../nuvem/listagemAlunos'
import { useEffect, useMemo, useState } from 'react'
import { ROTULO_PAPEL, ROTULO_SITUACAO, useConta, type Perfil, type Situacao } from '../../nuvem/conta'
import { definirSituacao, excluirConta, listarPerfis } from '../../nuvem/gestao'
import { ModerarVitrine } from '../vitrine/ModerarVitrine'
import { AdminPagamentos, AdminPlanos, AdminRepasses } from '../planos/AdminCobranca'
import { AdminPrecos } from '../planos/AdminPrecos'
import { AdminVendas } from '../planos/AdminVendas'
import { AdminAlunosNovos } from './AdminAlunosNovos'
import { AdminWhatsApp } from './AdminWhatsApp'
import { AdminPerfilPersonal } from '../perfilPersonal/AdminPerfilPersonal'
import { lerAlunoAguarda, salvarConfig } from '../../nuvem/planos'
import { ROTULO_TIPO, listarResultados, type ResultadoNuvem, type TipoResultado } from '../../nuvem/resultados'
import { abrirFichaDaConta, listarFichas, type Ficha } from '../../nuvem/fichas'
import { FichaAluno } from '../alunos/FichaAluno'

type Aba = 'vendas' | 'novos' | 'whatsapp' | 'aguardando' | 'profissionais' | 'perfil-personal' | 'alunos' | 'resultados' | 'vitrine' | 'planos' | 'precos' | 'pagamentos' | 'repasses'

/** Tela do administrador: libera, bloqueia e exclui profissionais e alunos. */
export function Admin({ onVoltar }: { onVoltar: () => void }) {
  const { perfil: eu } = useConta()
  const [aba, setAba] = useState<Aba>('aguardando')
  const [perfis, setPerfis] = useState<Perfil[]>([])
  const [fichas, setFichas] = useState<Ficha[]>([])
  const [resultados, setResultados] = useState<ResultadoNuvem[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [abrindo, setAbrindo] = useState<string | null>(null)

  async function abrirFicha(alunoId: string) {
    setAbrindo(alunoId)
    setErro(null)
    const r = await abrirFichaDaConta(alunoId)
    setAbrindo(null)
    setErro(r.erro)
    if (r.ficha) {
      setFicha(r.ficha)
      window.scrollTo(0, 0)
    }
  }

  async function carregar() {
    setCarregando(true)
    const [p, r, f] = await Promise.all([listarPerfis(), listarResultados(), listarFichas()])
    setFichas(f.fichas)
    setPerfis(p.perfis.filter((x) => x.id !== eu?.id))
    setResultados(r.lista)
    setErro(p.erro ?? r.erro ?? f.erro)
    setCarregando(false)
  }

  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const nomePorId = useMemo(() => new Map(perfis.map((p) => [p.id, p.nome || p.email])), [perfis])
  const aguardando = perfis.filter((p) => p.situacao === 'pendente')
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const filtrar = (lista: Perfil[]) => (termo ? lista.filter((p) => `${p.nome} ${p.email}`.toLocaleLowerCase('pt-BR').includes(termo)) : lista)
  const lista =
    aba === 'aguardando' ? aguardando : aba === 'profissionais' ? filtrar(perfis.filter((p) => p.papel === 'profissional')) : filtrar(perfis.filter((p) => p.papel === 'aluno'))

  const semConta = fichasSemAcesso(fichas)
  const fichasVisiveis = fichasSemAcesso(fichas, busca)

  async function mudar(p: Perfil, nova: Situacao) {
    const erro = await definirSituacao(p.id, nova)
    if (erro) setErro(erro)
    else setPerfis((ps) => ps.map((x) => (x.id === p.id ? { ...x, situacao: nova } : x)))
  }

  async function excluir(p: Perfil) {
    const qtd = resultados.filter((r) => r.enviado_por === p.id || r.aluno_id === p.id).length
    const texto = `Excluir ${p.nome || p.email} (${ROTULO_PAPEL[p.papel].toLowerCase()})?\n\nApaga a conta e ${qtd} resultado(s) dela. Não tem como desfazer.`
    if (!confirm(texto)) return
    const erro = await excluirConta(p.id)
    if (erro) setErro(erro)
    else carregar()
  }

  if (ficha && eu?.papel === 'admin') {
    return (
      <FichaAluno
        ficha={ficha}
        meuId={eu.id}
        podeEditar
        nome={ficha.nome}
        textoVoltar="Alunos"
        onVoltar={() => setFicha(null)}
        onMudou={carregar}
      />
    )
  }

  return (
    <div className="tela">
      <header className="topo">
        <button className="voltar" onClick={onVoltar}>
          ← Início
        </button>
        <button className="voltar" onClick={carregar}>
          Atualizar
        </button>
      </header>

      <h1>Administração</h1>
      <p className="dica-sec">Você gerencia todos os profissionais, alunos, resultados, fotos da vitrine, planos, pagamentos e repasses do FormaCerta. Você recebe um e-mail a cada cadastro novo.</p>

      <div className="numeros">
        <div>
          <strong>{perfis.filter((p) => p.papel === 'profissional').length}</strong> profissionais
        </div>
        <div>
          <strong>{perfis.filter((p) => p.papel === 'aluno').length + semConta.length}</strong> alunos
        </div>
        <div>
          <strong>{resultados.length}</strong> resultados
        </div>
      </div>

      <div className="escolha abas">
        <button className={aba === 'vendas' ? 'ativo' : ''} onClick={() => setAba('vendas')}>
          Vendas
        </button>
        <button className={aba === 'novos' ? 'ativo' : ''} onClick={() => setAba('novos')}>
          Alunos novos
        </button>
        <button className={aba === 'whatsapp' ? 'ativo' : ''} onClick={() => setAba('whatsapp')}>
          WhatsApp
        </button>
        <button className={aba === 'aguardando' ? 'ativo' : ''} onClick={() => setAba('aguardando')}>
          Aguardando{aguardando.length > 0 && ` (${aguardando.length})`}
        </button>
        <button className={aba === 'profissionais' ? 'ativo' : ''} onClick={() => setAba('profissionais')}>
          Profissionais
        </button>
        <button className={aba === 'perfil-personal' ? 'ativo' : ''} onClick={() => setAba('perfil-personal')}>
          Perfil do Personal
        </button>
        <button className={aba === 'alunos' ? 'ativo' : ''} onClick={() => setAba('alunos')}>
          Alunos
        </button>
        <button className={aba === 'resultados' ? 'ativo' : ''} onClick={() => setAba('resultados')}>
          Resultados
        </button>
        <button className={aba === 'vitrine' ? 'ativo' : ''} onClick={() => setAba('vitrine')}>
          Vitrine
        </button>
        <button className={aba === 'planos' ? 'ativo' : ''} onClick={() => setAba('planos')}>
          Planos
        </button>
        <button className={aba === 'precos' ? 'ativo' : ''} onClick={() => setAba('precos')}>
          Preços
        </button>
        <button className={aba === 'pagamentos' ? 'ativo' : ''} onClick={() => setAba('pagamentos')}>
          Pagamentos
        </button>
        <button className={aba === 'repasses' ? 'ativo' : ''} onClick={() => setAba('repasses')}>
          Repasses
        </button>
      </div>

      {erro && <p className="mensagem erro">{erro}</p>}
      {carregando && <p className="carregando">Carregando…</p>}

      {!carregando && (aba === 'aguardando' || aba === 'profissionais' || aba === 'alunos') && (
        <>
          {aba === 'aguardando' && <QuemEspera />}
          {aba !== 'aguardando' && (
            <label className="campo">
              <input placeholder={aba === 'alunos' ? 'Buscar por nome, e-mail ou telefone' : 'Buscar por nome ou e-mail'} value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
          )}
          {lista.length === 0 && (aba !== 'alunos' || fichasVisiveis.length === 0) && <p className="dica-sec">{aba === 'aguardando' ? 'Ninguém aguardando liberação.' : 'Ninguém por aqui ainda.'}</p>}
          {aba === 'alunos' && fichasVisiveis.map((f) => (
            <section className="cartao pessoa" key={`ficha-${f.id}`}>
              <div className="pessoa-topo">
                <div>
                  <h3>{f.nome}</h3>
                  <p className="dica-sec">{f.telefone || 'Telefone não informado'}</p>
                  <p className="dica-sec">Ficha de acompanhamento · desde {new Date(f.criado_em).toLocaleDateString('pt-BR')}</p>
                </div>
                <span className="chip chip-neutro">Sem conta de acesso</span>
              </div>
              <button className="botao" onClick={() => { setFicha(f); window.scrollTo(0, 0) }}>Abrir ficha</button>
            </section>
          ))}
          {lista.map((p) => (
            <section className="cartao pessoa" key={p.id}>
              <div className="pessoa-topo">
                <div>
                  <h3>{p.nome || 'Sem nome'}</h3>
                  <p className="dica-sec">
                    {p.email}
                    {p.registro && ` · registro ${p.registro}`}
                  </p>
                  <p className="dica-sec">
                    {ROTULO_PAPEL[p.papel]} · desde {new Date(p.criado_em).toLocaleDateString('pt-BR')}
                    {p.profissional_id && ` · aluno de ${nomePorId.get(p.profissional_id) ?? 'profissional excluído'}`}
                  </p>
                </div>
                <span className={`chip ${p.situacao === 'liberado' ? 'chip-ok' : p.situacao === 'pendente' ? 'chip-atencao' : 'chip-alerta'}`}>
                  {ROTULO_SITUACAO[p.situacao]}
                </span>
              </div>
              {aba === 'alunos' && eu?.papel === 'admin' && (
                <button className="botao" disabled={abrindo !== null} onClick={() => abrirFicha(p.id)}>
                  {abrindo === p.id ? 'Abrindo ficha…' : 'Abrir ficha'}
                </button>
              )}
              <div className="acoes-linha">
                {p.situacao !== 'liberado' && (
                  <button className="botao" onClick={() => mudar(p, 'liberado')}>
                    Liberar
                  </button>
                )}
                {p.situacao === 'liberado' && (
                  <button className="botao-sec" onClick={() => mudar(p, 'bloqueado')}>
                    Bloquear
                  </button>
                )}
                <button className="botao-sec perigo" onClick={() => excluir(p)}>
                  Excluir
                </button>
              </div>
            </section>
          ))}
        </>
      )}

      {!carregando && aba === 'perfil-personal' && <AdminPerfilPersonal nomePorId={nomePorId} />}

      {!carregando && aba === 'resultados' && <ResumoResultados resultados={resultados} nomePorId={nomePorId} />}

      {!carregando && aba === 'vitrine' && <ModerarVitrine nomePorId={nomePorId} />}

      {!carregando && aba === 'planos' && <AdminPlanos perfis={perfis} />}

      {!carregando && aba === 'precos' && <AdminPrecos nomePorId={nomePorId} />}

      {!carregando && aba === 'pagamentos' && <AdminPagamentos nomePorId={nomePorId} />}

      {!carregando && aba === 'repasses' && <AdminRepasses />}
      {aba === 'vendas' && <AdminVendas />}
      {aba === 'novos' && <AdminAlunosNovos />}
      {aba === 'whatsapp' && <AdminWhatsApp />}
    </div>
  )
}

function ResumoResultados({ resultados, nomePorId }: { resultados: ResultadoNuvem[]; nomePorId: Map<string, string> }) {
  const porTipo = (Object.keys(ROTULO_TIPO) as TipoResultado[]).map((t) => ({ t, n: resultados.filter((r) => r.tipo === t).length }))
  return (
    <>
      <section className="cartao">
        <h2>Por tipo de teste</h2>
        <ul className="historico">
          {porTipo.map(({ t, n }) => (
            <li key={t}>
              <span className="linha">
                <span>{ROTULO_TIPO[t]}</span>
                <span className="nota">{n}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="cartao">
        <h2>Últimos enviados</h2>
        {resultados.length === 0 && <p className="dica-sec">Nenhum resultado enviado ainda.</p>}
        <ul className="historico">
          {resultados.slice(0, 50).map((r) => (
            <li key={r.id}>
              <span className="linha">
                <span>
                  {ROTULO_TIPO[r.tipo]} · {r.apelido || (r.aluno_id && nomePorId.get(r.aluno_id)) || 'sem nome'}
                  <br />
                  <small className="dica-sec">
                    {new Date(r.feito_em).toLocaleDateString('pt-BR')} · por {nomePorId.get(r.enviado_por) ?? 'você'}
                  </small>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** O administrador escolhe se o aluno que se cadastra sozinho espera liberação. */
function QuemEspera() {
  const [aguarda, setAguarda] = useState<boolean | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    lerAlunoAguarda().then(setAguarda)
  }, [])

  // Sem o SQL novo a coluna não existe: o quadro não aparece.
  if (aguarda === null) return null

  async function mudar(v: boolean) {
    const e = await salvarConfig({ aluno_aguarda_liberacao: v })
    setErro(e)
    if (!e) setAguarda(v)
  }

  return (
    <section className="cartao formulario">
      <h2>Aluno que se cadastra sozinho</h2>
      <div className="escolha">
        <button className={aguarda ? 'ativo' : ''} onClick={() => mudar(true)}>
          Espera eu liberar
        </button>
        <button className={!aguarda ? 'ativo' : ''} onClick={() => mudar(false)}>
          Entra direto
        </button>
      </div>
      <p className="dica-sec">
        {aguarda
          ? 'O aluno novo fica aqui em Aguardando até você liberar. O personal sempre espera. Aluno cadastrado pelo personal entra direto.'
          : 'O aluno novo entra na hora, no plano Grátis (o que é do Aluno Pro continua travado até ele pagar). O personal sempre espera.'}
      </p>
      {erro && <p className="mensagem erro">{erro}</p>}
    </section>
  )
}
