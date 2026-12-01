import { useEffect, useState } from 'react'
import { supabase } from '../../nuvem/cliente'
import { detectarFoto } from '../../pose/detector'
import { analyzeView, bodyVisible, computeScore } from '../../pose/analysis'
import { VIEWS, type ViewResult } from '../../pose/types'
import { nomeArquivo, secao } from '../../relatorio/conteudo'
import { gerarPdf } from '../../relatorio/pdf'
import { carregarProfissional, perfilPreenchido } from '../../relatorio/profissional'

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

export function AvaliacaoWhatsApp({ conversaId, recebida, aberta = false }: { conversaId: string; recebida: boolean; aberta?: boolean }) {
  const [avaliacao, setAvaliacao] = useState<Avaliacao | null>(null)
  const [erro, setErro] = useState('')
  const [conclusao, setConclusao] = useState('')
  const [gerando, setGerando] = useState(false)

  useEffect(() => {
    let ativo = true
    setAvaliacao(null)
    setErro('')
    supabase.rpc('avaliacao_whatsapp_admin', { p_conversa: conversaId }).then(({ data, error }) => {
      if (!ativo) return
      if (error && recebida) setErro('Não foi possível carregar a avaliação recebida.')
      if (data) setAvaliacao(data as Avaliacao)
    })
    return () => { ativo = false }
  }, [conversaId, recebida])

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
      const views: ViewResult[] = []
      for (const foto of avaliacao.fotos) views.push(await analisarFoto(foto))
      if (views.some((v) => !v.findings.length)) {
        setErro('O corpo precisa estar visível nas quatro fotos. Peça novas imagens antes de emitir o relatório.')
        return
      }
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

  if (!avaliacao) return erro ? <p role="alert" className="mensagem erro">{erro}</p> : null
  return (
    <details className="cartao" open={aberta || undefined}>
      <summary>Avaliação de postura recebida</summary>
      <p>{avaliacao.nome} · {avaliacao.objetivo}</p>
      <div className="guia-postura-fotos">
        {avaliacao.fotos.map((foto) => {
          const legenda = VIEWS.find((v) => v.id === foto.view)?.label
          return <figure key={foto.view} className="guia-postura-foto">
            <img src={foto.image} alt={legenda} loading="lazy" width={foto.width} height={foto.height} />
            <figcaption>{legenda}</figcaption>
          </figure>
        })}
      </div>
      <label className="campo">Conclusão do profissional
        <textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} rows={3} maxLength={2000} />
      </label>
      {erro && <p role="alert" className="mensagem erro">{erro}</p>}
      <button className="botao-sec" onClick={() => void baixar()} disabled={gerando || !conclusao.trim()}>
        {gerando ? 'Preparando PDF…' : 'Baixar relatório em PDF'}
      </button>
      <p className="dica-sec">Envie o PDF pelo WhatsApp da equipe após a revisão.</p>
    </details>
  )
}
