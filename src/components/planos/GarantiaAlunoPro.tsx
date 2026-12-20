import { useState } from 'react'
import { garantia, estadoGarantia, type OfertaGarantia, type StatusGarantia } from '../../nuvem/garantia'
import { lerPagamento } from '../../nuvem/planos'
import type { Pedido } from './Pagamento'

export function GarantiaAlunoPro({ oferta, status, onPagar, onMudou }: { oferta: OfertaGarantia | null; status: StatusGarantia | null; onPagar: (p: Pedido) => void; onMudou: () => void }) {
  const [aceite,setAceite] = useState(false)
  const [forma,setForma] = useState<'pix'|'cartao'>('pix')
  const [ocupado,setOcupado] = useState(false)
  const [erro,setErro] = useState('')
  if (!oferta && !status) return null
  async function aceitar() {
    if (!oferta || !aceite || ocupado) return
    setOcupado(true); setErro('')
    try {
      const { resultado } = await garantia<{pagamento:string}>({acao:'aceitar_garantia',oferta:oferta.oferta,termos:oferta.termos,valor:24.90,ciclo:'mensal',forma,consentiu:true})
      if (!resultado) { setErro('Não foi possível confirmar o pedido. Consulte a equipe antes de repetir.'); return }
      const pagamento = await lerPagamento(resultado.pagamento)
      if (!pagamento) { setErro('Pedido registrado. Confira Meus pagamentos antes de repetir.'); onMudou(); return }
      onPagar({tipo:'pendente',pagamento,garantia:true})
    } catch { setErro('Não foi possível conferir o pedido. Consulte a equipe antes de repetir.') }
    finally { setOcupado(false) }
  }
  async function solicitar() {
    if (!status || ocupado || !confirm('Solicitar o estorno integral deste pagamento? O acesso referente ao pagamento estornado poderá ser encerrado após a confirmação.')) return
    setOcupado(true); setErro('')
    try {
      const { resultado } = await garantia({acao:'solicitar_estorno',pagamento:status.pagamento_id})
      if (!resultado) setErro('Não foi possível confirmar a solicitação. Consulte a equipe antes de repetir.')
      onMudou()
    } catch { setErro('Não foi possível conferir a solicitação. Consulte a equipe.') }
    finally { setOcupado(false) }
  }
  return <section className="cartao destaque">
    <h2>Aluno Pro · garantia de 7 dias</h2>
    {status ? <>
      <p>{estadoGarantia(status)}</p>
      {status.contrato && <p>Prazo para solicitar: {new Date(status.contrato.garantia_ate).toLocaleString('pt-BR')}</p>}
      {!status.estorno && !status.confirmado && status.contrato && Date.parse(status.contrato.garantia_ate)>=Date.now() && <button className="botao-sec" disabled={ocupado} onClick={solicitar}>Solicitar estorno integral</button>}
      <button className="link" onClick={onMudou}>Atualizar situação</button>
    </> : oferta?.termos==='aluno-pro-garantia-7d-v1' && Number(oferta.preco)===24.90 && oferta.periodo==='mensal' ? <>
      <p><strong>R$ 24,90 agora, por mês.</strong> Não é teste grátis. O acesso é liberado após a confirmação do pagamento.</p>
      <p>Se não gostar, solicite o estorno integral em até 7 dias (168 horas) a partir da liberação do acesso. O pedido de estorno não é confirmação do reembolso; você acompanha o andamento nesta tela. Cancelar renovação não é solicitar estorno.</p>
      <label><input type="radio" name="forma-garantia" checked={forma==='pix'} onChange={()=>setForma('pix')}/> Pix</label>
      <label><input type="radio" name="forma-garantia" checked={forma==='cartao'} onChange={()=>setForma('cartao')}/> Cartão de crédito</label>
      <p><label><input type="checkbox" checked={aceite} onChange={e=>setAceite(e.target.checked)}/> Li e aceito pagar R$ 24,90 agora pelo plano mensal, com as condições da garantia de 7 dias.</label></p>
      <button className="botao" disabled={!aceite || ocupado} onClick={aceitar}>Confirmar termos e ir ao pagamento</button>
    </> : null}
    {erro && <p className="mensagem erro">{erro}</p>}
  </section>
}
