import { ArrowDownToLine, ChevronDown, ChevronUp, GripHorizontal } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

type Posicao = 'acima' | 'abaixo'
const DISTANCIA_ARRASTE = 24

/** Duas posições sem sobrepor a conversa. O mesmo editor continua montado ao mover. */
export function WhatsAppChatLayout({ historico, compositor, ultimaMensagem }: {
  historico: ReactNode
  compositor?: ReactNode
  ultimaMensagem?: number
}) {
  const [posicao, setPosicao] = useState<Posicao>('abaixo')
  const lista = useRef<HTMLDivElement>(null)
  const caixa = useRef<HTMLDivElement>(null)
  const noFinal = useRef(true)
  const inicioArraste = useRef<{ id: number; y: number } | null>(null)
  const arrastou = useRef(false)
  const movendo = useRef(false)

  function irAoFinal() {
    const el = lista.current
    if (el) el.scrollTop = el.scrollHeight
  }

  useLayoutEffect(() => {
    if (noFinal.current) irAoFinal()
  }, [ultimaMensagem])

  useLayoutEffect(() => {
    if (!movendo.current) return
    movendo.current = false
    caixa.current?.scrollIntoView({ block: 'nearest' })
  }, [posicao])

  function mover(nova: Posicao) {
    if (nova === posicao) return
    movendo.current = true
    setPosicao(nova)
  }

  const historicoVisivel = (
    <div
      key="historico"
      ref={lista}
      className="chat-mensagens whatsapp-conversa-historico"
      role="region"
      aria-label="Histórico da conversa"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget
        noFinal.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48
      }}
    >
      {historico}
    </div>
  )

  const caixaMovel = compositor && (
    <div key="compositor" className="whatsapp-caixa-movel" ref={caixa}>
      <div className="whatsapp-caixa-controles">
        <button
          className="whatsapp-mover-caixa"
          type="button"
          aria-label={posicao === 'abaixo' ? 'Mover caixa para cima' : 'Mover caixa para baixo'}
          title="Arraste para cima ou para baixo, ou toque para mover"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            arrastou.current = false
            inicioArraste.current = { id: e.pointerId, y: e.clientY }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerUp={(e) => {
            const inicio = inicioArraste.current
            inicioArraste.current = null
            if (inicio?.id !== e.pointerId) return
            const distancia = e.clientY - inicio.y
            if (Math.abs(distancia) < DISTANCIA_ARRASTE) return
            arrastou.current = true
            mover(distancia < 0 ? 'acima' : 'abaixo')
          }}
          onPointerCancel={() => { inicioArraste.current = null; arrastou.current = false }}
          onClick={(e) => {
            const deveMover = e.detail === 0 || !arrastou.current
            arrastou.current = false
            if (deveMover) mover(posicao === 'abaixo' ? 'acima' : 'abaixo')
          }}
        >
          <GripHorizontal size={16} aria-hidden="true" />
          {posicao === 'abaixo' ? 'Mover para cima' : 'Mover para baixo'}
          {posicao === 'abaixo' ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        {ultimaMensagem != null && (
          <button type="button" className="whatsapp-ir-ultima" onClick={irAoFinal}>
            <ArrowDownToLine size={14} aria-hidden="true" /> Última mensagem
          </button>
        )}
      </div>
      {compositor}
    </div>
  )

  return <div className="whatsapp-conversa-layout">{posicao === 'acima' ? [caixaMovel, historicoVisivel] : [historicoVisivel, caixaMovel]}</div>
}
