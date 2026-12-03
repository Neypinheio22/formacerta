import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../nuvem/cliente'
import { detectarFoto } from '../../pose/detector'
import { computeScore } from '../../pose/analysis'
import { VIEWS, type ViewResult } from '../../pose/types'
import { nomeArquivo, ROTULO_POSTURA, textoPontuacao } from '../../relatorio/conteudo'
import { baixarPdf, compartilharPdf, gerarPdf, svgParaImagem } from '../../relatorio/pdf'
import { carregarProfissional, perfilPreenchido } from '../../relatorio/profissional'
import { analiseCompleta, secaoWhatsApp } from '../../relatorio/avaliacaoWhatsApp'
import { PosePhoto } from '../PosePhoto'
import { avaliarFotoRecebida, type FotoRecebida } from '../../pose/avaliarFotos'
import './AvaliacaoWhatsApp.css'

type Foto = FotoRecebida
type Avaliacao = { conversa_id: string; ficha_id: string; analise: { views: ViewResult[] } | null; conclusao: string; nome: string; objetivo: string; enviado_em: string; fotos: Foto[] }

async function analisarFotos(a: Avaliacao, ativo = () => true): Promise<ViewResult[]> {
  const views: ViewResult[] = []
  for (const foto of a.fotos) {
    if (!ativo()) return []
    const guardados = a.analise?.views.find((v) => v.view === foto.view)?.landmarks
    try { views.push(await avaliarFotoRecebida({ ...foto, landmarks: guardados ?? foto.landmarks }, detectarFoto)) }
    catch { views.push({ ...foto, landmarks: [], findings: [] }) }
  }
  return views
}

async function guardarAnalise(a: Avaliacao, views: ViewResult[], conclusao: string | null) {
  const completa = analiseCompleta(views)
  const resumo = { completa, score: completa ? computeScore(views.flatMap((v) => v.findings)) : null, views: views.map(({ view, landmarks, findings }) => ({ view, landmarks, findings })) }
  const { data, error } = await supabase.rpc('avaliacao_whatsapp_revisar', { p_conversa: a.conversa_id, p_analise: resumo, p_conclusao: conclusao === null ? null : conclusao.trim() })
  if (error || !data) throw new Error('Não foi possível guardar a avaliação na ficha. Tente novamente.')
}

function avisoFotos(views: ViewResult[]) {
  const faltam = VIEWS.filter((v) => !views.some((r) => r.view === v.id && r.findings.length)).map((v) => v.label.toLowerCase())
  return `Não foi possível analisar: ${faltam.join(', ')}. Tente novamente. Se persistir, peça novas fotos dessas vistas com o corpo inteiro visível.`
}

export function AvaliacaoWhatsApp({ conversaId, fichaId, recebida = false }: { conversaId?: string; fichaId?: string; recebida?: boolean }) {
  const fotosRef = useRef<HTMLDivElement>(null)
  const [avaliacao, setAvaliacao] = useState<Avaliacao | null>(null)
  const [erro, setErro] = useState('')
  const [conclusao, setConclusao] = useState('')
  const [gerando, setGerando] = useState(false)
  const [pdfPronto, setPdfPronto] = useState<Blob | null>(null)
  const [profissional] = useState(carregarProfissional)
  const doPersonal = perfilPreenchido(profissional)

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
    setAnalisando(false)
    async function carregar() {
      try {
        const { data, error } = await (fichaId ? supabase.rpc('avaliacao_whatsapp_da_ficha', { p_ficha: fichaId }) : supabase.rpc('avaliacao_whatsapp_admin', { p_conversa: conversaId }))
        if (!ativo) return
        if (error) throw error
        if (data) {
          const a = data as Avaliacao
          setAvaliacao(a)
          setConclusao(a.conclusao ?? '')
          setAnalisando(true)
          const views = await analisarFotos(a, () => ativo)
          if (!ativo) return
          setAnalise(views)
          await guardarAnalise(a, views, null)
          if (!analiseCompleta(views)) setErro(avisoFotos(views))
        }
        else if (recebida) setErro('A avaliação não apareceu nesta consulta. Toque em tentar novamente.')
      } catch {
        if (ativo) setErro('Não foi possível carregar ou guardar a avaliação. Tente novamente.')
      } finally {
        if (ativo) { setCarregando(false); setAnalisando(false) }
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [conversaId, fichaId, recebida, tentativa])

  async function prepararAnalise() {
    if (!avaliacao) return null
    if (analise && analiseCompleta(analise)) return analise
    const views = await analisarFotos(avaliacao)
    setAnalise(views)
    return views
  }

  async function mostrarAnalise() {
    if (analisando || gerando) return
    setAnalisando(true)
    setErro('')
    try {
      const views = await prepararAnalise()
      if (views) {
        await salvar(views)
        if (!analiseCompleta(views)) setErro(avisoFotos(views))
      }
    } catch {
      setErro('Não foi possível analisar as quatro fotos. Confira se o corpo está inteiro e tente novamente com conexão à internet.')
    } finally {
      setAnalisando(false)
    }
  }

  async function salvar(views = analise) {
    if (!avaliacao) return
    if (!views) throw new Error('Analise as quatro fotos primeiro.')
    await guardarAnalise(avaliacao, views, conclusao)
  }

  async function baixar() {
    if (!avaliacao || gerando || (doPersonal && !conclusao.trim()) || !analise || !analiseCompleta(analise)) return
    setGerando(true)
    setErro('')
    try {
      await salvar()
      const views = analise
      const svgs = [...(fotosRef.current?.querySelectorAll<SVGSVGElement>('svg') ?? [])]
      if (svgs.length !== 4) throw new Error('As quatro fotos analisadas precisam estar disponíveis.')
      const fotosMarcadas = await Promise.all(svgs.map(async (svg, i) => ({ ...await svgParaImagem(svg), legenda: VIEWS.find((v) => v.id === avaliacao.fotos[i].view)?.label })))
      const pdf = await gerarPdf({
        modo: doPersonal ? 'personal' : 'preliminar',
        profissional,
        avaliado: avaliacao.nome,
        data: avaliacao.enviado_em,
        conclusao: conclusao.trim(),
        secoes: [{ ...secaoWhatsApp(avaliacao.conversa_id, avaliacao.enviado_em, views, !doPersonal), fotos: fotosMarcadas }],
      })
      setPdfPronto(pdf)
      baixarPdf(pdf, nomeArquivo(avaliacao.nome, new Date(avaliacao.enviado_em)))
    } catch {
      setErro('Não foi possível gerar o PDF. Verifique a conexão e tente novamente.')
    } finally {
      setGerando(false)
    }
  }

  if (carregando && !avaliacao) return recebida ? <p role="status">Carregando as quatro fotos…</p> : null
  if (!avaliacao) return erro ? <div>
    <p role="alert" className="mensagem erro">{erro}</p>
    <button className="botao-sec" onClick={() => setTentativa((n) => n + 1)}>Tentar novamente</button>
  </div> : null
  return (
    <section className="cartao avaliacao-whatsapp-detalhes" aria-label="Avaliação de postura recebida">
      <h3>Avaliação de postura recebida</h3>
      <p>{avaliacao.nome} · {avaliacao.objetivo}</p>
      <p className="dica-sec">Fotos vinculadas à ficha em Alunos. As observações ficam salvas na ficha ao gerar o PDF.</p>
      <div className="avaliacao-whatsapp-fotos" ref={fotosRef}>
        {avaliacao.fotos.map((foto) => {
          const pontos = analise?.find((v) => v.view === foto.view)?.landmarks
          const legenda = VIEWS.find((v) => v.id === foto.view)?.label
          return <figure key={foto.view} className="avaliacao-whatsapp-foto">
            <button type="button" className="avaliacao-whatsapp-ampliar" onClick={() => setAmpliada(foto)} aria-label={`Ampliar foto de ${legenda?.toLowerCase()}`}>
              <PosePhoto {...foto} landmarks={pontos?.length === 33 ? pontos : null} />
              <span>Ampliar foto</span>
            </button>
            <figcaption>{legenda}</figcaption>
          </figure>
        })}
      </div>
      {ampliada && <div className="avaliacao-whatsapp-ampliada" role="dialog" aria-modal="true" aria-label="Foto ampliada" onKeyDown={(e) => { if (e.key === 'Escape') setAmpliada(null); if (e.key === 'Tab') e.preventDefault() }}>
        <button className="botao-sec" autoFocus onClick={() => setAmpliada(null)}>Fechar foto</button>
        <PosePhoto {...ampliada} landmarks={analise?.find((v) => v.view === ampliada.view)?.landmarks.length === 33 ? analise.find((v) => v.view === ampliada.view)!.landmarks : null} />
      </div>}
      <button className="botao" disabled={analisando || gerando} onClick={() => void mostrarAnalise()}>
        {analisando ? 'Analisando as fotos…' : analise && analiseCompleta(analise) ? 'Avaliação concluída' : 'Analisar novamente as fotos'}
      </button>
      {analise && <div className="avaliacao-whatsapp-analise" aria-live="polite">
        <h4>{analiseCompleta(analise) ? textoPontuacao(computeScore(analise.flatMap((v) => v.findings))) : 'Avaliação incompleta · aguardando foto válida'}</h4>
        {analise.map((vista) => <section key={vista.view}>
          <h4>{VIEWS.find((v) => v.id === vista.view)?.label}</h4>
          {!vista.findings.length && <p>Refaça esta foto com o corpo inteiro, da cabeça aos pés.</p>}
          {vista.findings.map((achado) => <div key={achado.id} className="avaliacao-whatsapp-achado">
            <strong>{achado.title} · {achado.value}</strong>
            <span>{ROTULO_POSTURA[achado.status]}</span>
            <p>{achado.detail}</p>
          </div>)}
        </section>)}
        <p className="dica-sec">Confira os achados com as fotos antes de registrar suas observações.</p>
      </div>}
      <p className="dica-sec">A avaliação é calculada como no fluxo normal do app. Revise as marcações e os achados antes de concluir.</p>
      {!doPersonal && <p className="dica-sec">Você pode baixar e compartilhar a avaliação preliminar sem preencher dados profissionais.</p>}
      <label className="campo">{doPersonal ? 'Conclusão do profissional' : 'Observações da avaliação (opcional)'}
        <textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} rows={3} maxLength={2000} />
      </label>
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
      <button className="botao-sec" onClick={() => void baixar()} disabled={gerando || analisando || (doPersonal && !conclusao.trim()) || !analise || !analiseCompleta(analise)}>
        {gerando ? 'Preparando PDF…' : 'Baixar relatório em PDF'}
      </button>
      {pdfPronto && <button className="botao" onClick={() => void compartilharPdf(pdfPronto, nomeArquivo(avaliacao.nome, new Date(avaliacao.enviado_em)), 'Avaliação FormaCerta').catch(() => setErro('Não foi possível compartilhar. Use o PDF baixado.'))}>Compartilhar PDF pelo WhatsApp</button>}
      <p className="dica-sec">Envie o PDF pelo WhatsApp da equipe após a revisão.</p>
    </section>
  )
}
