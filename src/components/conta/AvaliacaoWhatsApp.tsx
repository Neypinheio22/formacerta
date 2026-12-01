import { useEffect, useState } from 'react'
import { supabase } from '../../nuvem/cliente'
import { detectarFoto } from '../../pose/detector'
import { analyzeView, bodyVisible, computeScore } from '../../pose/analysis'
import { VIEWS, type ViewResult } from '../../pose/types'
import { nomeArquivo, ROTULO_POSTURA, textoPontuacao } from '../../relatorio/conteudo'
import { baixarPdf, compartilharPdf, gerarPdf } from '../../relatorio/pdf'
import { carregarProfissional, perfilPreenchido } from '../../relatorio/profissional'
import { analiseCompleta, secaoWhatsApp } from '../../relatorio/avaliacaoWhatsApp'
import './AvaliacaoWhatsApp.css'

type Foto = Pick<ViewResult, 'view' | 'image' | 'width' | 'height'>
type Avaliacao = { conversa_id: string; ficha_id: string; analise: { views: ViewResult[] } | null; conclusao: string; nome: string; objetivo: string; enviado_em: string; fotos: Foto[] }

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

export function AvaliacaoWhatsApp({ conversaId, fichaId, recebida = false }: { conversaId?: string; fichaId?: string; recebida?: boolean }) {
  const [avaliacao, setAvaliacao] = useState<Avaliacao | null>(null)
  const [erro, setErro] = useState('')
  const [conclusao, setConclusao] = useState('')
  const [gerando, setGerando] = useState(false)
  const [pdfPronto, setPdfPronto] = useState<Blob | null>(null)

  const [carregando, setCarregando] = useState(true)
  const [tentativa, setTentativa] = useState(0)
  const [analise, setAnalise] = useState<ViewResult[] | null>(null)
  const [analisando, setAnalisando] = useState(false)
  const [ampliada, setAmpliada] = useState<Foto | null>(null)
  useEffect(() => { setPdfPronto(null) }, [conversaId, fichaId, conclusao, analise])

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
        const { data, error } = await (fichaId ? supabase.rpc('avaliacao_whatsapp_da_ficha', { p_ficha: fichaId }) : supabase.rpc('avaliacao_whatsapp_admin', { p_conversa: conversaId }))
        if (!ativo) return
        if (error) throw error
        if (data) {
          const a = data as Avaliacao
          setAvaliacao(a)
          setConclusao(a.conclusao ?? '')
          if (a.analise?.views) setAnalise(a.fotos.map((f) => ({ ...f, landmarks: [], findings: a.analise!.views.find((v) => v.view === f.view)?.findings ?? [] })))
        }
        else if (recebida) setErro('A avaliação não apareceu nesta consulta. Toque em tentar novamente.')
      } catch {
        if (ativo) setErro('Não foi possível carregar as fotos. Tente novamente.')
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [conversaId, fichaId, recebida, tentativa])

  async function prepararAnalise() {
    if (!avaliacao) return null
    if (analise && analiseCompleta(analise)) return analise
    const views: ViewResult[] = []
    for (const foto of avaliacao.fotos) {
      try { views.push(await analisarFoto(foto)) }
      catch { views.push({ ...foto, landmarks: [], findings: [] }) }
    }
    setAnalise(views)
    return views
  }

  async function mostrarAnalise() {
    if (analisando || gerando) return
    setAnalisando(true)
    setErro('')
    try {
      const views = await prepararAnalise()
      if (views && analiseCompleta(views)) await salvar(views)
      else setErro('A leitura automática ficou incompleta. Você pode revisar as fotos, escrever sua conclusão e gerar o PDF sem pontuação automática.')
    } catch {
      setErro('Não foi possível analisar as quatro fotos. Confira se o corpo está inteiro e tente novamente com conexão à internet.')
    } finally {
      setAnalisando(false)
    }
  }

  async function salvar(views = analise) {
    if (!avaliacao) return
    const resumo = views && analiseCompleta(views) ? { score: computeScore(views.flatMap((v) => v.findings)), views: views.map(({ view, findings }) => ({ view, findings })) } : null
    const { data, error } = await supabase.rpc('avaliacao_whatsapp_revisar', { p_conversa: avaliacao.conversa_id, p_analise: resumo, p_conclusao: conclusao.trim() })
    if (error || !data) throw new Error('Não foi possível guardar a revisão na ficha.')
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
      await salvar()
      const views = analise ?? avaliacao.fotos.map((f) => ({ ...f, landmarks: [], findings: [] }))
      const pdf = await gerarPdf({
        modo: 'personal',
        profissional,
        avaliado: avaliacao.nome,
        data: avaliacao.enviado_em,
        conclusao: conclusao.trim(),
        secoes: [{ ...secaoWhatsApp(avaliacao.conversa_id, avaliacao.enviado_em, views), fotos: avaliacao.fotos.map((f) => ({ ...f, legenda: VIEWS.find((v) => v.id === f.view)?.label })) }],
      })
      setPdfPronto(pdf)
      baixarPdf(pdf, nomeArquivo(avaliacao.nome, new Date(avaliacao.enviado_em)))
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
      <p className="dica-sec">Fotos vinculadas à ficha da aluna em Alunos. A conclusão fica salva na ficha ao gerar o PDF.</p>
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
        {analisando ? 'Analisando as quatro fotos…' : analise && analiseCompleta(analise) ? 'Análise disponível abaixo' : 'Ver análise da avaliação (opcional)'}
      </button>
      {analise && analiseCompleta(analise) && <div className="avaliacao-whatsapp-analise" aria-live="polite">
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
      <p className="dica-sec">A leitura automática é opcional. Revise as quatro fotos antes de concluir.</p>
      <label className="campo">Conclusão do profissional
        <textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} rows={3} maxLength={2000} />
      </label>
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
      <button className="botao-sec" onClick={() => void baixar()} disabled={gerando || analisando || !conclusao.trim()}>
        {gerando ? 'Preparando PDF…' : 'Baixar relatório em PDF'}
      </button>
      {pdfPronto && <button className="botao" onClick={() => void compartilharPdf(pdfPronto, nomeArquivo(avaliacao.nome, new Date(avaliacao.enviado_em)), 'Avaliação FormaCerta').catch(() => setErro('Não foi possível compartilhar. Use o PDF baixado.'))}>Compartilhar PDF pelo WhatsApp</button>}
      <p className="dica-sec">Envie o PDF pelo WhatsApp da equipe após a revisão.</p>
    </section>
  )
}
