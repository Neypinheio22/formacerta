# Rascunho: reconciliação transacional
Não aplicar em produção. A função Edge implantada **não importa** o helper. Flag continua falsa. Banco descartável, IDs sintéticos.

O webhook existente ignora estornos, aceita excesso no valor e chama confirmar_pagamento. Para pedidos aceitos de garantia, somente a resposta de GET autenticado do Mercado Pago pode alimentar o novo RPC. Confirmado e estorno_confirmado encerram sem chamar o RPC antigo; revisão deve gerar incidente persistente/monitorado sem fallback nem afirmar sucesso; retry responde não-2xx. Somente legado permite o fluxo original. O contrato é criado na mesma transação do primeiro acesso; estorno completo preserva o pagamento histórico e cria ledger próprio. Uma renovação paga ou pendente, extensão divergente ou situação divergente mantém o estado de acesso e gera revisão. Estorno externo também é registrado, sem criar segunda fila de estorno. Fatos inválidos ou estado desconhecido devem ir para revisão; a revisão durável, painel de acesso/reconciliação e relatórios líquidos ainda precisam ser implementados.

Antes de ativação:
- Ajustar TODOS os caminhos atuais (confirmar_pagamento, escolher_plano, whatsapp_pedir_plano, renovar_plano, cancelar_assinatura e outros writers) para coordenar bloqueios e não alterar pedido de garantia por fora do RPC; testar concorrência real em réplica de esquema.
- Confirmar identidade do ambiente e vendedor Mercado Pago, validação de assinatura do aviso, GET direto, roteamento e status persistente; testar cartão e Pix reais apenas no sandbox. O adapter espera live_mode boolean, pix/bank_transfer, credit_card, amount e refunded numéricos; confirmar respostas efetivas dos produtos ativos no ambiente de teste.
- Integrar worker com a chave persisted, GET final, lease, fila de revisão; não lançar pedido automático após estorno externo e não enviar sucesso antes de conciliação.
- Tratar novos pagamentos após expiração, reemissão Pix, duplicados, chargebacks, aprovação recebida após estorno e conflitos de renovação em ambiente isolado. A revisão de acesso é intencionalmente manual.
- Adicionar aceite explícito ao checkout, UI de prazo/solicitação/status, relatório caixa líquido, adequar promessa anterior, testes completos e aprovação de publicação.

Referências oficiais:
https://www.mercadopago.com.br/developers/pt/docs/your-integrations/credentials
https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/test-accounts
https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/get-payment/get

Sandbox requer credencial de teste da aplicação fornecida pelo painel do vendedor e configuração exclusiva de teste (comprador de teste/cartões de teste quando aplicável). Não há sandbox anônimo nem credencial neste fixture; não usar token de produção, não solicitar credenciais por chat.
