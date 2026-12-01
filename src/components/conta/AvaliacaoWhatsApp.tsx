import { useEffect, useState } from 'react'
import { supabase } from '../../nuvem/cliente'
import { detectarFoto } from '../../pose/detector'
import { analyzeView, bodyVisible, computeScore } from '../../pose/analysis'
import { VIEWS, type ViewResult } from '../../pose/types'
import { nomeArquivo, secao, ROTULO_POSTURA, textoPontuacao } from '../../relatorio/conteudo'
import { gerarPdf } from '../../relatorio/pdf'
import { carregarProfissional, perfilPreenchido } from '../../relatorio/profissional'
import './AvaliacaoWhatsApp.css'

type Foto = Pick<ViewResult, 'view' | 'image' | 'width' | 'height'>
type Avaliacao = { nome: string; objetivo: string; enviado_em: string; fotos: Foto[] }

async function analisarFoto(foto: Foto): Promise<ViewResult> {
  const imagem = new Image()
  imagem.src = foto.image
  await imagem.decode()
  const landmarks = await detectarFoto(imagem)
  return {
    ...foto,
    width: imagem.naturalWidth,
    height: imagem.naturalHeight,
    landmarks: landmarks ?? [],
    findings: landmarks && bodyVisible(foto.view, landmarks)
      ? analyzeView(foto.view, landmarks, imagem.naturalWidth, imagem.naturalHeight)
      : [],
  }
}

export function AvaliacaoWhatsApp({ conversaId, recebida }: { conversaId: string; recebida: boolean }) {
  const [avaliacao, setAvaliacao] = useState<Avaliacao | null>(null)
  const [erro, setErro] = useState('')
  const [conclusao, setConclusao] = useState('')
  const [gerando, setGerando] = useState(false)

  const [carregando, setCarregando] = useState(true)
  const [tentativa, setTentativa] = useState(0)
  const [analise, setAnalise] = useState<ViewResult[] | null>(null)
  const [analisando, setAnalisando] = useState(false)
  const [ampliada, setAmpliada] = useState<Foto | null>(null)

  useEffect(() => {
    let ativo = true
    setAvaliacao(null)
    setAnalise(null)
    setConclusao('')
    setAmpliada(null)
    setErro('')
    setCarregando(true)
    async function carregar() {
      try {
        const { data, error } = await supabase.rpc('avaliacao_whatsapp_admin', { p_conversa: conversaId })
        if (!ativo) return
        if (error) throw error
        if (data) setAvaliacao(data as Avaliacao)
        else if (recebida) setErro('A avaliação não apareceu nesta consulta. Toque em tentar novamente.')
      } catch {
        if (ativo) setErro('Não foi possível carregar as fotos. Tente novamente.')
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [conversaId, recebida, tentativa])

  async function prepararAnalise() {
    if (!avaliacao) return null
    if (analise) return analise
    const views: ViewResult[] = []
    for (const foto of avaliacao.fotos) views.push(await analisarFoto(foto))
    if (views.some((v) => !v.findings.length)) {
      throw new Error('Corpo incompleto nas imagens')
    }
    setAnalise(views)
    return views
  }

  async function mostrarAnalise() {
    if (analisando || gerando) return
    setAnalisando(true)
    setErro('')
    try {
      await prepararAnalise()
    } catch {
      setErro('Não foi possível analisar as quatro fotos. Confira se o corpo está inteiro e tente novamente com conexão à internet.')
    } finally {
      setAnalisando(false)
    }
  }

  async function baixar() {
    if (!avaliacao || gerando || !conclusao.trim()) return
    const profissional = carregarProfissional()
    if (!perfilPreenchido(profissional) || !profissional.registro.trim()) {
      setErro('Preencha o perfil e o registro do profissional na área de Relatórios antes de gerar o PDF.')
      return
    }
    setGerando(true)
    setErro('')
    try {
      const views = await prepararAnalise()
      if (!views) return
      const registro = {
        id: conversaId,
        date: avaliacao.enviado_em,
        views,
        score: computeScore(views.flatMap((v) => v.findings)),
      }
      const pdf = await gerarPdf({
        modo: 'personal',
        profissional,
        avaliado: avaliacao.nome,
        data: avaliacao.enviado_em,
        conclusao: conclusao.trim(),
        secoes: [{ ...secao({ tipo: 'postura', registro }), fotos: [] }],
      })
      const url = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = url
      link.download = nomeArquivo(avaliacao.nome, new Date(avaliacao.enviado_em))
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch {
      setErro('Não foi possível gerar o PDF. Verifique a conexão e tente novamente.')
    } finally {
      setGerando(false)
    }
  }

  if (carregando) return recebida ? <p role="status">Carregando as quatro fotos…</p> : null
  if (!avaliacao) return erro ? <div>
    <p role="alert" className="mensagem erro">{erro}</p>
    <button className="botao-sec" onClick={() => setTentativa((n) => n + 1)}>Tentar novamente</button>
  </div> : null
  return (
    <section className="cartao avaliacao-whatsapp-detalhes" aria-label="Avaliação de postura recebida">
      <h3>Avaliação de postura recebida</h3>
      <p>{avaliacao.nome} · {avaliacao.objetivo}</p>
      <div className="avaliacao-whatsapp-fotos">
        {avaliacao.fotos.map((foto) => {
          const legenda = VIEWS.find((v) => v.id === foto.view)?.label
          return <figure key={foto.view} className="avaliacao-whatsapp-foto">
            <button type="button" className="avaliacao-whatsapp-ampliar" onClick={() => setAmpliada(foto)} aria-label={`Ampliar foto de ${legenda?.toLowerCase()}`}>
              <img src={foto.image} alt={legenda} width={foto.width} height={foto.height} />
              <span>Ampliar foto</span>
            </button>
            <figcaption>{legenda}</figcaption>
          </figure>
        })}
      </div>
      {ampliada && <div className="avaliacao-whatsapp-ampliada" role="dialog" aria-modal="true" aria-label="Foto ampliada" onKeyDown={(e) => { if (e.key === 'Escape') setAmpliada(null); if (e.key === 'Tab') e.preventDefault() }}>
        <button className="botao-sec" autoFocus onClick={() => setAmpliada(null)}>Fechar foto</button>
        <img src={ampliada.image} alt={VIEWS.find((v) => v.id === ampliada.view)?.label} />
      </div>}
      <button className="botao" disabled={analisando || gerando} onClick={() => void mostrarAnalise()}>
        {analisando ? 'Analisando as quatro fotos…' : analise ? 'Análise disponível abaixo' : 'Ver análise da avaliação'}
      </button>
      {analise && <div className="avaliacao-whatsapp-analise" aria-live="polite">
        <h4>{textoPontuacao(computeScore(analise.flatMap((v) => v.findings)))}</h4>
        {analise.map((vista) => <section key={vista.view}>
          <h4>{VIEWS.find((v) => v.id === vista.view)?.label}</h4>
          {vista.findings.map((achado) => <div key={achado.id} className="avaliacao-whatsapp-achado">
            <strong>{achado.title} · {achado.value}</strong>
            <span>{ROTULO_POSTURA[achado.status]}</span>
            <p>{achado.detail}</p>
          </div>)}
        </section>)}
        <p className="dica-sec">Confira os achados com as fotos antes de escrever a conclusão profissional.</p>
      </div>}
      <label className="campo">Conclusão do profissional
        <textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} rows={3} maxLength={2000} />
      </label>
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
      <button className="botao-sec" onClick={() => void baixar()} disabled={gerando || analisando || !conclusao.trim()}>
        {gerando ? 'Preparando PDF…' : 'Baixar relatório em PDF'}
      </button>
      <p className="dica-sec">Envie o PDF pelo WhatsApp da equipe após a revisão.</p>
    </section>
  )
}
