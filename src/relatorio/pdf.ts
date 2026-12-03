// Monta o PDF do relatório em A4, com texto de verdade (dá para copiar e fica leve).

import type { Status } from '../pose/types'
import { dataCurta } from '../testes/formato'
import type { Secao } from './conteudo'
import { contato, registroCompleto, type Profissional } from './profissional'

export type Imagem = { image: string; width: number; height: number; legenda?: string }

/** Relatório assinado, do próprio aluno ou preliminar da equipe sem dados profissionais. */
export type ModoRelatorio = 'personal' | 'aluno' | 'preliminar'

export type DadosRelatorio = {
  modo: ModoRelatorio
  profissional: Profissional
  avaliado: string
  data: string
  conclusao: string
  secoes: (Secao & { fotos: Imagem[] })[]
}

type Cor = [number, number, number]
const VERDE: Cor = [18, 150, 90]
const TEXTO: Cor = [20, 28, 36]
const CINZA: Cor = [100, 112, 122]
const COR_STATUS: Record<Status, Cor> = { ok: [18, 150, 90], atencao: [185, 140, 0], alerta: [210, 40, 40] }

// Cores oficiais do FormaCerta.
const MARCA: Cor = [54, 242, 148]
const FUNDO_MARCA: Cor = [2, 11, 22]
export const ALTURA_FAIXA = 24

const A4 = { w: 210, h: 297 }
const M = 16
const LARGURA = A4.w - 2 * M
const BASE = A4.h - 18

const formato = (dataUrl: string) => (dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG')

// A fonte padrão do PDF não tem setas nem emojis: troca por equivalentes e tira o resto.
const TROCAS: [RegExp, string][] = [
  [/→/g, '->'],
  [/≥/g, '>='],
  [/≤/g, '<='],
  [/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/gu, ''],
]
export const textoPdf = (t: string) => TROCAS.reduce((x, [de, para]) => x.replace(de, para), t)

function limparDados(d: DadosRelatorio): DadosRelatorio {
  return {
    ...d,
    avaliado: textoPdf(d.avaliado),
    conclusao: textoPdf(d.conclusao),
    secoes: d.secoes.map((s) => ({
      ...s,
      titulo: textoPdf(s.titulo),
      fotos: s.fotos.map((f) => ({ ...f, legenda: f.legenda && textoPdf(f.legenda) })),
      linhas: s.linhas.map((l) => ({ ...l, rotulo: textoPdf(l.rotulo), valor: textoPdf(l.valor) })),
      textos: s.textos.map(textoPdf),
      listas: s.listas.map((l) => ({ titulo: textoPdf(l.titulo), itens: l.itens.map(textoPdf) })),
      observacoes: textoPdf(s.observacoes),
      aviso: textoPdf(s.aviso),
    })),
  }
}

export async function gerarPdf(dados: DadosRelatorio): Promise<Blob> {
  const d = limparDados(dados)
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = M

  const cor = (c: Cor) => doc.setTextColor(c[0], c[1], c[2])
  const fonte = (tamanho: number, estilo: 'normal' | 'bold' | 'italic' = 'normal') => {
    doc.setFont('helvetica', estilo)
    doc.setFontSize(tamanho)
  }
  // Altura de uma linha de texto em mm para o tamanho de fonte atual.
  const altLinha = () => (doc.getFontSize() * 0.3528) * 1.35

  const novaPagina = () => {
    doc.addPage()
    y = M
  }
  const garantir = (h: number) => {
    if (y + h > BASE) novaPagina()
  }

  /** Escreve texto quebrado em linhas e avança o y. */
  const paragrafo = (texto: string, x = M, largura = LARGURA) => {
    for (const l of doc.splitTextToSize(texto, largura) as string[]) {
      garantir(altLinha())
      doc.text(l, x, y + altLinha() * 0.75)
      y += altLinha()
    }
  }

  // Faixa da marca FormaCerta no topo da primeira página.
  faixaMarca(doc, dados.modo === 'preliminar' ? 'Avaliação preliminar de postura' : undefined)
  y = ALTURA_FAIXA + 8

  const p = d.profissional
  const doPersonal = d.modo === 'personal'
  const preliminar = d.modo === 'preliminar'

  // Cabeçalho: logo e dados do profissional (só no relatório do personal).
  if (doPersonal) {
    let xTexto = M
    let altCabecalho = 0
    if (p.logo) {
      const escala = Math.min(40 / p.logo.width, 22 / p.logo.height)
      const w = p.logo.width * escala
      const h = p.logo.height * escala
      doc.addImage(p.logo.image, formato(p.logo.image), M, y, w, h)
      xTexto = M + w + 6
      altCabecalho = h
    }
    let yTexto = y
    const linhaCabecalho = (texto: string, tamanho: number, estilo: 'normal' | 'bold', c: Cor) => {
      if (!texto.trim()) return
      fonte(tamanho, estilo)
      cor(c)
      doc.text(texto, xTexto, yTexto + altLinha() * 0.75, { maxWidth: A4.w - M - xTexto })
      yTexto += altLinha()
    }
    linhaCabecalho(p.nome || 'Profissional', 14, 'bold', TEXTO)
    linhaCabecalho(p.profissao, 10, 'normal', CINZA)
    linhaCabecalho(registroCompleto(p), 10, 'bold', TEXTO)
    linhaCabecalho(contato(p), 9, 'normal', CINZA)
    y += Math.max(altCabecalho, yTexto - y) + 4
    doc.setDrawColor(VERDE[0], VERDE[1], VERDE[2])
    doc.setLineWidth(0.8)
    doc.line(M, y, A4.w - M, y)
    y += 8
  }

  fonte(16, 'bold')
  cor(TEXTO)
  doc.text(preliminar ? 'Relatório preliminar de postura' : doPersonal ? 'Relatório de avaliação' : 'Relatório do aluno', M, y)
  y += 7
  fonte(11)
  doc.text(`Avaliado: ${d.avaliado || '—'}`, M, y)
  doc.text(`Data: ${dataCurta(d.data)}`, A4.w - M, y, { align: 'right' })
  y += 8
  if (!doPersonal) {
    fonte(9.5, 'italic')
    cor(CINZA)
    paragrafo(preliminar
      ? 'Avaliação preliminar emitida pela equipe FormaCerta a partir das fotos recebidas, sem assinatura profissional.'
      : 'Relatório gerado pelo próprio aluno no FormaCerta, para ser analisado por um profissional qualificado (educação física, fisioterapia ou medicina).')
    y += 4
  }

  for (const s of d.secoes) {
    garantir(30)
    doc.setFillColor(232, 248, 239)
    doc.rect(M, y, LARGURA, 9, 'F')
    fonte(12, 'bold')
    cor(TEXTO)
    doc.text(s.titulo, M + 3, y + 6.2)
    fonte(10)
    cor(CINZA)
    doc.text(dataCurta(s.data), A4.w - M - 3, y + 6.2, { align: 'right' })
    y += 13

    // Rótulo à esquerda, valor à direita (colorido pelo status).
    const colValor = M + 62
    for (const l of s.linhas) {
      fonte(10)
      const valor = doc.splitTextToSize(l.valor, A4.w - M - colValor) as string[]
      const rotulo = doc.splitTextToSize(l.rotulo, colValor - M - 3) as string[]
      const h = Math.max(valor.length, rotulo.length) * altLinha()
      garantir(h)
      cor(CINZA)
      doc.text(rotulo, M, y + altLinha() * 0.75)
      fonte(10, 'bold')
      cor(l.status ? COR_STATUS[l.status] : TEXTO)
      doc.text(valor, colValor, y + altLinha() * 0.75)
      y += h + 1
    }

    fonte(10)
    cor(TEXTO)
    for (const t of s.textos) {
      y += 1
      paragrafo(t)
    }

    for (const lista of s.listas) {
      y += 2
      garantir(10)
      fonte(10, 'bold')
      cor(TEXTO)
      paragrafo(lista.titulo)
      fonte(10)
      for (const item of lista.itens) {
        const linhas = doc.splitTextToSize(item, LARGURA - 5) as string[]
        garantir(altLinha())
        doc.text('•', M + 1, y + altLinha() * 0.75)
        for (const l of linhas) {
          garantir(altLinha())
          doc.text(l, M + 5, y + altLinha() * 0.75)
          y += altLinha()
        }
      }
    }

    if (s.fotos.length) {
      y += 3
      // Duas fotos por linha, grandes o bastante para o profissional ver os ângulos.
      const porLinha = s.fotos.length === 1 ? 1 : 2
      const gap = 6
      const w = porLinha === 1 ? 90 : (LARGURA - gap) / 2
      for (let i = 0; i < s.fotos.length; i += porLinha) {
        const linha = s.fotos.slice(i, i + porLinha)
        const h = Math.max(...linha.map((f) => Math.min(120, (w * f.height) / f.width)))
        const comLegenda = linha.some((f) => f.legenda)
        garantir(h + (comLegenda ? 6 : 0))
        linha.forEach((f, j) => {
          const escala = Math.min(w / f.width, h / f.height)
          const fw = f.width * escala
          const fh = f.height * escala
          const x = M + j * (w + gap)
          doc.addImage(f.image, formato(f.image), x + (w - fw) / 2, y, fw, fh)
          if (f.legenda) {
            fonte(9, 'bold')
            cor(CINZA)
            doc.text(f.legenda, x + w / 2, y + h + 4, { align: 'center' })
          }
        })
        y += h + (comLegenda ? 8 : 4)
      }
    }

    if (s.observacoes.trim()) {
      y += 2
      garantir(12)
      fonte(10, 'bold')
      cor(TEXTO)
      paragrafo(doPersonal ? 'Observações do profissional' : 'Observações')
      fonte(10)
      paragrafo(s.observacoes)
    }

    y += 1
    fonte(8.5, 'italic')
    cor(CINZA)
    paragrafo(s.aviso)
    y += 6
  }

  if (d.conclusao.trim()) {
    garantir(16)
    fonte(12, 'bold')
    cor(TEXTO)
    paragrafo(preliminar ? 'Observações da avaliação' : doPersonal ? 'Conclusão e conduta' : 'Observações do aluno')
    y += 1
    fonte(10)
    paragrafo(d.conclusao)
    y += 6
  }

  // Assinatura do profissional, ou espaço para o profissional que vai analisar o relatório do aluno.
  if (d.modo === 'aluno') {
    garantir(40)
    y += 4
    fonte(10, 'bold')
    cor(TEXTO)
    paragrafo('Análise do profissional')
    fonte(9)
    cor(CINZA)
    paragrafo('Espaço para o profissional que receber este relatório anotar a conduta e assinar.')
    doc.setDrawColor(CINZA[0], CINZA[1], CINZA[2])
    doc.setLineWidth(0.2)
    for (let i = 0; i < 3; i++) {
      y += 8
      doc.line(M, y, A4.w - M, y)
    }
  }
  if (!preliminar) {
    garantir(28)
    y += 14
    doc.setDrawColor(CINZA[0], CINZA[1], CINZA[2])
    doc.setLineWidth(0.3)
    doc.line(A4.w / 2 - 40, y, A4.w / 2 + 40, y)
    y += 5
    fonte(10, 'bold')
    cor(TEXTO)
    doc.text(doPersonal ? p.nome || 'Profissional' : 'Profissional responsável e registro', A4.w / 2, y, { align: 'center' })
    if (doPersonal && p.registro.trim()) {
      y += 5
      fonte(9)
      cor(CINZA)
      doc.text(registroCompleto(p), A4.w / 2, y, { align: 'center' })
    }
  }

  // Rodapé em todas as páginas.
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    doc.setPage(i)
    doc.setDrawColor(MARCA[0], MARCA[1], MARCA[2])
    doc.setLineWidth(0.6)
    doc.line(M, A4.h - 14, A4.w - M, A4.h - 14)
    desenharSimbolo(doc, M, A4.h - 12.2, 4.5)
    fonte(8)
    cor(CINZA)
    doc.text('Relatório feito com o FormaCerta · triagem, não diagnóstico médico', M + 6, A4.h - 9)
    doc.text(`Página ${i} de ${total}`, A4.w - M, A4.h - 9, { align: 'right' })
  }

  return doc.output('blob')
}

export type Doc = InstanceType<typeof import('jspdf').jsPDF>

/** Símbolo do FormaCerta (bolinha e check formando uma pessoa), no mesmo desenho do app. */
export function desenharSimbolo(doc: Doc, x: number, y: number, tamanho: number) {
  const k = tamanho / 64
  doc.setFillColor(MARCA[0], MARCA[1], MARCA[2])
  doc.circle(x + 30 * k, y + 12 * k, 8 * k, 'F')
  doc.setDrawColor(MARCA[0], MARCA[1], MARCA[2])
  doc.setLineWidth(11 * k)
  doc.setLineCap('round')
  doc.setLineJoin('round')
  doc.lines(
    [
      [16 * k, 16 * k],
      [32 * k, -36 * k],
    ],
    x + 8 * k,
    y + 34 * k,
  )
  doc.setLineCap('butt')
  doc.setLineJoin('miter')
}

/** Faixa escura com a logo FormaCerta e o slogan, no topo do relatório. */
export function faixaMarca(doc: Doc, linha2 = 'Avaliação física com inteligência artificial') {
  doc.setFillColor(FUNDO_MARCA[0], FUNDO_MARCA[1], FUNDO_MARCA[2])
  doc.rect(0, 0, A4.w, ALTURA_FAIXA, 'F')
  doc.setFillColor(MARCA[0], MARCA[1], MARCA[2])
  doc.rect(0, ALTURA_FAIXA, A4.w, 1.2, 'F')
  desenharSimbolo(doc, M, 5, 14)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.setTextColor(255, 255, 255)
  const xNome = M + 17
  doc.text('Forma', xNome, 15)
  doc.setTextColor(MARCA[0], MARCA[1], MARCA[2])
  doc.text('Certa', xNome + doc.getTextWidth('Forma'), 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(200, 214, 224)
  doc.text('Treine certo. Evolua sempre.', A4.w - M, 11, { align: 'right' })
  doc.setTextColor(MARCA[0], MARCA[1], MARCA[2])
  doc.text(linha2, A4.w - M, 16, { align: 'right' })
}

/** Converte um SVG da tela (foto com o esqueleto e as medidas) em JPEG para o PDF. */
export function svgParaImagem(svg: SVGSVGElement, larguraMax = 900): Promise<Imagem> {
  const vb = svg.viewBox.baseVal
  const escala = Math.min(1, larguraMax / vb.width)
  const width = Math.round(vb.width * escala)
  const height = Math.round(vb.height * escala)
  const copia = svg.cloneNode(true) as SVGSVGElement
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copia.setAttribute('width', String(width))
  copia.setAttribute('height', String(height))
  const texto = new XMLSerializer().serializeToString(copia)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve({ image: canvas.toDataURL('image/jpeg', 0.82), width, height })
      } catch (e) {
        reject(e)
      }
    }
    img.onerror = reject
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(texto)
  })
}

/** Abre a folha de compartilhar do celular (WhatsApp, e-mail…) com o PDF. Sem suporte, baixa o arquivo. */
export async function compartilharPdf(pdf: Blob, nome: string, texto: string): Promise<'compartilhado' | 'baixado' | 'cancelado'> {
  const arquivo = new File([pdf], nome, { type: 'application/pdf' })
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: nome, text: texto })
      return 'compartilhado'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado'
    }
  }
  baixarPdf(pdf, nome)
  return 'baixado'
}

export function baixarPdf(pdf: Blob, nome: string) {
  const url = URL.createObjectURL(pdf)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
