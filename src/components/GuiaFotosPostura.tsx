import { useLayoutEffect, useRef } from 'react'
import { VIEWS } from '../pose/types'

export function GuiaFotosPostura({ etapa }: { etapa: number }) {
  const faixa = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const trilha = faixa.current
    const cartao = trilha?.children[etapa] as HTMLElement | undefined
    if (trilha && cartao) trilha.scrollLeft = cartao.offsetLeft
  }, [etapa])

  return (
    <div className="guia-postura">
      <p className="dica-sec">Deslize para ver as quatro posições.</p>
      <div ref={faixa} className="guia-postura-fotos" tabIndex={0} role="region" aria-label="Posições da avaliação de postura">
        {VIEWS.map(({ id, label }, i) => (
          <figure key={id} className="guia-postura-foto" aria-current={etapa === i ? 'step' : undefined}>
            <img src={`/aluno/pose-${id}.webp`} alt={`Posição de ${label.toLowerCase()}, com o corpo inteiro visível`} width={360} height={420} />
            <figcaption>{i + 1}/{VIEWS.length} · {label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}
