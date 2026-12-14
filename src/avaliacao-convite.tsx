import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { FundoHex } from './components/FundoHex'
import { Logo } from './components/Logo'
import { PostureAssessment } from './components/PostureAssessment'
import { supabase } from './nuvem/cliente'
import type { Assessment } from './pose/types'
import { textoPontuacao } from './relatorio/conteudo'
import { linkVoltarWhatsApp, resumoConvite, type ResumoConvite } from './relatorio/resultadoConvite'
import './index.css'
import './avaliacao-convite.css'

type Etapa = 'verificando' | 'indisponivel' | 'dados' | 'fotos' | 'revisao' | 'enviado'
const convite = new URLSearchParams(location.hash.slice(1)).get('convite') ?? ''
const valido = /^[a-f0-9]{64}$/.test(convite)
const objetivos = ['Entender minha postura', 'Começar a treinar', 'Melhorar meu treino', 'Outro']

function AvaliacaoConvite() {
  const [etapa, setEtapa] = useState<Etapa>(valido ? 'verificando' : 'indisponivel')
  const [erro, setErro] = useState('')
  const [nome, setNome] = useState('')
  const [objetivo, setObjetivo] = useState('')
  const [adulto, setAdulto] = useState(false)
  const [autorizou, setAutorizou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [avaliacao, setAvaliacao] = useState<Assessment | null>(null)
  const [resultado, setResultado] = useState<ResumoConvite | null>(null)

  useEffect(() => {
    if (!valido) return
    let ativo = true
    async function verificar() {
      const { data, error } = await supabase.rpc('avaliacao_whatsapp_status', { p_convite: convite })
      if (!ativo) return
      if (error) setErro('Não foi possível abrir o convite agora. Recarregue a página para tentar novamente.')
      setEtapa(data === 'enviado' ? 'enviado' : data === 'disponivel' ? 'dados' : 'indisponivel')
    }
    void verificar()
    return () => { ativo = false }
  }, [])

  async function enviar() {
    if (!avaliacao || enviando || !autorizou) return
    setEnviando(true)
    setErro('')
    try {
      const fotos = avaliacao.views.map(({ view, image, width, height, landmarks }) => ({ view, image, width, height, landmarks }))
      const { data, error } = await supabase.rpc('avaliacao_whatsapp_enviar', {
        p_convite: convite,
        p_nome: nome.trim(),
        p_objetivo: objetivo,
        p_adulto: adulto,
        p_autorizou: autorizou,
        p_fotos: fotos,
      })
      if (error || data !== true) {
        setErro('Não foi possível enviar. Tente novamente. Se o convite expirou, peça outro pelo WhatsApp.')
        return
      }
      // Resultado na hora: guarda a leitura automática e o robô manda a nota no WhatsApp.
      let resumo: ResumoConvite | null = null
      try { resumo = resumoConvite(avaliacao.views) } catch { resumo = null }
      if (resumo) {
        const guardou = await supabase.rpc('avaliacao_whatsapp_resultado', { p_convite: convite, p_analise: resumo }).then(({ data }) => data === true, () => false)
        if (!guardou) resumo = null
      }
      setResultado(resumo?.completa ? resumo : null)
      setAvaliacao(null)
      setEtapa('enviado')
    } catch {
      setErro('A conexão caiu. Suas fotos continuam aqui. Tente enviar novamente.')
    } finally {
      setEnviando(false)
    }
  }

  if (etapa === 'fotos') {
    return <PostureAssessment comGuia textoFinal="Revisar envio" onCancel={() => setEtapa('dados')} onDone={(a) => {
      setAvaliacao(a)
      setEtapa('revisao')
    }} />
  }

  return (
    <main className="tela convite-avaliacao">
      <header className="convite-capa">
        <img src="../aluno/avaliacao-feminino.webp" alt="" />
        <Logo />
      </header>
      {etapa === 'verificando' && <p role="status">Abrindo sua avaliação…</p>}
      {etapa === 'indisponivel' && <><h1>Convite indisponível</h1><p>Abra o link recebido do FormaCerta ou peça um novo convite na mesma conversa do WhatsApp.</p></>}
      {etapa === 'dados' && <>
        <h1>Sua avaliação grátis</h1>
        <p className="convite-introducao">Vamos começar por você.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim() && objetivo && adulto) setEtapa('fotos') }}>
          <label className="campo">Como podemos chamar você?
            <input name="nome" autoComplete="given-name" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required />
          </label>
          <fieldset>
            <legend>O que você quer melhorar?</legend>
            {objetivos.map((opcao) => <label className="convite-opcao" key={opcao}>
              <input type="radio" name="objetivo" checked={objetivo === opcao} onChange={() => setObjetivo(opcao)} required /> {opcao}
            </label>)}
          </fieldset>
          <label className="convite-opcao"><input type="checkbox" checked={adulto} onChange={(e) => setAdulto(e.target.checked)} required /> Tenho 18 anos ou mais.</label>
          <button className="botao grande" type="submit">Ir para as fotos <span aria-hidden="true">→</span></button>
        </form>
        <p className="convite-retorno">Assim que você enviar, sua nota de 0 a 100 aparece aqui e no WhatsApp.</p>
      </>}
      {etapa === 'revisao' && <>
        <h1>Enviar avaliação</h1>
        <p>As quatro fotos, seu nome e seu objetivo serão enviados ao FormaCerta para calcular a sua avaliação, mostrar o resultado aqui e mandá-lo na sua conversa do WhatsApp. A equipe também pode revisar as fotos e preparar o relatório completo.</p>
        <label className="convite-opcao"><input type="checkbox" checked={autorizou} onChange={(e) => setAutorizou(e.target.checked)} disabled={enviando} /> Autorizo o envio das fotos e informações para essa finalidade.</label>
        <p><a href="../privacidade.html" target="_blank" rel="noreferrer">Política de privacidade</a></p>
        <button className="botao grande" type="button" disabled={!autorizou || enviando} onClick={() => void enviar()}>{enviando ? 'Enviando…' : 'Enviar avaliação'}</button>
        <button className="botao-sec" type="button" disabled={enviando} onClick={() => { setAvaliacao(null); setEtapa('fotos') }}>Refazer fotos</button>
      </>}
      {etapa === 'enviado' && resultado?.score != null && <>
        <h1>Sua avaliação está pronta</h1>
        <div className="convite-nota" role="status">
          <strong>{resultado.score}</strong><span>de 100</span>
          <p>{textoPontuacao(resultado.score)}</p>
        </div>
        {resultado.pontos.length > 0
          ? <><h2>Os pontos que mais pedem atenção</h2><ul className="convite-pontos">{resultado.pontos.map((p) => <li key={p}>{p}</li>)}</ul></>
          : <p>Nenhum desvio importante apareceu nas fotos.</p>}
        <p className="convite-aviso">Triagem pelas fotos, não diagnóstico médico. Não substitui a avaliação de um profissional.</p>
        <h2>Agora veja seu exercício em vídeo</h2>
        <p>No Aluno Pro, você grava o agachamento, o app conta as repetições e mostra onde ajustar.</p>
        <a className="botao grande" href={linkVoltarWhatsApp()}>Voltar para o WhatsApp <span aria-hidden="true">→</span></a>
        <p className="convite-retorno">Seu resultado também chega na conversa do WhatsApp em alguns minutos.</p>
      </>}
      {etapa === 'enviado' && resultado?.score == null && <>
        <h1>Avaliação recebida</h1>
        <p>Vamos revisar suas fotos. A equipe do FormaCerta retorna com o relatório na mesma conversa do WhatsApp.</p>
      </>}
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<><FundoHex /><AvaliacaoConvite /></>)
