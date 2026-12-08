/**
 * Questionário "Perfil do Personal" (pedido do Romildo, dez/2026).
 * Perguntas 1 a 8: texto do Romildo. Perguntas 9 a 16: sugestão do FormaCerta, para o Ney e o Romildo revisarem.
 * Para mudar um texto, mude aqui. Não troque a ordem das letras: as respostas salvas guardam a letra.
 */
export type Letra = 'A' | 'B' | 'C' | 'D'
export type Pergunta = { numero: number; texto: string; alternativas: Record<Letra, string> }
export type Etapa = { numero: number; titulo: string; perguntas: Pergunta[] }

export const LETRAS: Letra[] = ['A', 'B', 'C', 'D']

export const ETAPAS: Etapa[] = [
  {
    numero: 1,
    titulo: 'Sua realidade hoje',
    perguntas: [
      {
        numero: 1,
        texto: 'Quantos alunos você atende atualmente?',
        alternativas: {
          A: 'Ainda não tenho alunos ou estou conquistando os primeiros.',
          B: 'De 1 a 9 alunos.',
          C: 'De 10 a 30 alunos.',
          D: 'Mais de 30 alunos.',
        },
      },
      {
        numero: 2,
        texto: 'Como você organiza e entrega os treinos para seus alunos hoje?',
        alternativas: {
          A: 'Por planilhas ou documentos.',
          B: 'Pelo WhatsApp ou por mensagens individuais.',
          C: 'Por um aplicativo de prescrição.',
          D: 'Utilizando diferentes ferramentas, sem centralizar tudo em um único lugar.',
        },
      },
      {
        numero: 3,
        texto: 'Como você realiza seus atendimentos atualmente?',
        alternativas: {
          A: 'Principalmente de forma presencial.',
          B: 'Principalmente por consultoria online.',
          C: 'Combino atendimentos presenciais e online.',
          D: 'Ainda estou estruturando meu modelo de atendimento.',
        },
      },
      {
        numero: 4,
        texto: 'O que você mais gostaria de conquistar na sua consultoria nos próximos 12 meses?',
        alternativas: {
          A: 'Conquistar meus primeiros alunos e estabelecer minha carreira.',
          B: 'Aumentar minha carteira de alunos e ampliar meu faturamento.',
          C: 'Organizar melhor minha operação para atender com mais eficiência.',
          D: 'Fortalecer minha marca e oferecer uma experiência mais profissional aos meus alunos.',
        },
      },
    ],
  },
  {
    numero: 2,
    titulo: 'Sua rotina e seus desafios',
    perguntas: [
      {
        numero: 5,
        texto: 'Se você pudesse melhorar uma parte da sua rotina profissional hoje, qual escolheria?',
        alternativas: {
          A: 'Criar e atualizar os treinos com mais praticidade.',
          B: 'Organizar melhor os alunos e suas informações.',
          C: 'Ter mais tempo disponível para atender alunos e desenvolver minha consultoria.',
          D: 'Oferecer uma experiência mais profissional aos meus alunos.',
        },
      },
      {
        numero: 6,
        texto: 'Qual é o seu maior desafio ao gerenciar seus alunos no dia a dia?',
        alternativas: {
          A: 'Manter os treinos de cada aluno organizados e atualizados.',
          B: 'Acompanhar as informações e a evolução de cada aluno.',
          C: 'Conciliar a gestão dos alunos com as demais atividades da consultoria.',
          D: 'Administrar tudo de forma organizada enquanto minha carteira de alunos cresce.',
        },
      },
      {
        numero: 7,
        texto: 'Quanto tempo você costuma levar para montar ou atualizar o treino de um aluno?',
        alternativas: {
          A: 'Até 3 minutos.',
          B: 'Entre 4 e 10 minutos.',
          C: 'Entre 11 e 20 minutos.',
          D: 'Mais de 20 minutos.',
        },
      },
      {
        numero: 8,
        texto: 'Como você gostaria que fosse sua rotina de prescrição de treinos?',
        alternativas: {
          A: 'Mais rápida, para conseguir montar e atualizar treinos com praticidade.',
          B: 'Mais organizada, com os treinos e as informações dos alunos centralizados.',
          C: 'Mais eficiente, para dedicar menos tempo às tarefas operacionais.',
          D: 'Mais estruturada, para conseguir atender meus alunos sem complicar minha rotina.',
        },
      },
    ],
  },
  {
    numero: 3,
    titulo: 'O que você espera de um aplicativo',
    perguntas: [
      {
        numero: 9,
        texto: 'O que mais pesa na hora de escolher um aplicativo para a sua consultoria?',
        alternativas: {
          A: 'Preço acessível, que caiba no meu orçamento.',
          B: 'Recursos completos para prescrever e acompanhar os alunos.',
          C: 'Facilidade de uso, para mim e para os meus alunos.',
          D: 'Suporte rápido quando eu precisar de ajuda.',
        },
      },
      {
        numero: 10,
        texto: 'Qual recurso faria mais diferença no seu dia a dia?',
        alternativas: {
          A: 'Biblioteca de exercícios com vídeos para montar treinos em poucos minutos.',
          B: 'Avaliação de postura e testes físicos feitos pelo celular.',
          C: 'Acompanhar a execução dos treinos e a evolução de cada aluno.',
          D: 'Chat, avisos e cobranças dos alunos em um só lugar.',
        },
      },
      {
        numero: 11,
        texto: 'Quanto você investiria por mês em um aplicativo que organizasse a sua consultoria?',
        alternativas: {
          A: 'Até R$ 30 por mês.',
          B: 'De R$ 31 a R$ 60 por mês.',
          C: 'De R$ 61 a R$ 100 por mês.',
          D: 'Mais de R$ 100, se trouxer resultado para o meu negócio.',
        },
      },
    ],
  },
  {
    numero: 4,
    titulo: 'Como você cobra e quer crescer',
    perguntas: [
      {
        numero: 12,
        texto: 'Como você cobra seus alunos hoje?',
        alternativas: {
          A: 'Mensalidade fixa.',
          B: 'Por aula ou sessão avulsa.',
          C: 'Por pacotes (trimestral, semestral) ou planos de consultoria.',
          D: 'Ainda não tenho uma forma de cobrança definida.',
        },
      },
      {
        numero: 13,
        texto: 'Como chegam a maioria dos seus novos alunos?',
        alternativas: {
          A: 'Por indicação de outros alunos.',
          B: 'Pelo Instagram e outras redes sociais.',
          C: 'Pela academia ou estúdio onde atendo.',
          D: 'Ainda tenho dificuldade para conseguir alunos novos.',
        },
      },
      {
        numero: 14,
        texto: 'Qual seria o seu próximo passo para crescer?',
        alternativas: {
          A: 'Começar ou ampliar o atendimento online.',
          B: 'Vender avaliações e serviços extras além do treino.',
          C: 'Cobrar mais, entregando um acompanhamento mais completo.',
          D: 'Ganhar tempo na rotina para focar em conquistar alunos.',
        },
      },
    ],
  },
  {
    numero: 5,
    titulo: 'Conhecer o FormaCerta',
    perguntas: [
      {
        numero: 15,
        texto: 'Se um aplicativo reunisse treinos, avaliações e acompanhamento dos alunos em um só lugar, você:',
        alternativas: {
          A: 'Começaria a usar agora.',
          B: 'Gostaria de testar antes de decidir.',
          C: 'Precisaria conhecer melhor os recursos primeiro.',
          D: 'Por enquanto, não tenho interesse.',
        },
      },
      {
        numero: 16,
        texto: 'Como você prefere conhecer melhor o FormaCerta?',
        alternativas: {
          A: 'Testando sozinho, direto no aplicativo.',
          B: 'Com uma demonstração rápida por chamada de vídeo.',
          C: 'Conversando pelo WhatsApp com a equipe.',
          D: 'Recebendo um material explicativo.',
        },
      },
    ],
  },
]

export const PERGUNTAS: Pergunta[] = ETAPAS.flatMap((e) => e.perguntas)
export const TOTAL = PERGUNTAS.length

/** Respostas: número da pergunta → letra escolhida. */
export type Respostas = Partial<Record<number, Letra>>

export function etapaDa(numero: number): Etapa {
  return ETAPAS.find((e) => e.perguntas.some((p) => p.numero === numero)) ?? ETAPAS[0]
}

export function respondidas(r: Respostas): number {
  return PERGUNTAS.filter((p) => r[p.numero]).length
}

export function percentual(r: Respostas): number {
  return Math.round((respondidas(r) / TOTAL) * 100)
}

/** Primeira pergunta ainda sem resposta (ou a última, se todas foram respondidas). */
export function primeiraEmAberto(r: Respostas): number {
  return PERGUNTAS.find((p) => !r[p.numero])?.numero ?? TOTAL
}

export type Sinal = { texto: string; tipo: 'ok' | 'atencao' | 'neutro' }

/**
 * Leitura rápida para o administrador: em que fase o personal está, qual a dor
 * principal e se ele está pronto para testar. Usada no painel e, depois, no robô.
 */
export function leitura(r: Respostas): Sinal[] {
  const s: Sinal[] = []
  const fase = { A: 'Começando a carreira', B: 'Até 9 alunos', C: '10 a 30 alunos', D: 'Mais de 30 alunos' } as const
  if (r[1]) s.push({ texto: fase[r[1]], tipo: 'neutro' })
  if (r[2] && r[2] !== 'C') s.push({ texto: 'Sem app de treino hoje', tipo: 'atencao' })
  if (r[2] === 'C') s.push({ texto: 'Já usa outro app', tipo: 'neutro' })
  if (r[7] === 'C' || r[7] === 'D') s.push({ texto: 'Demora para montar treino', tipo: 'atencao' })
  const dor = { A: 'Quer praticidade no treino', B: 'Quer organizar alunos', C: 'Quer mais tempo', D: 'Quer parecer mais profissional' } as const
  if (r[5]) s.push({ texto: dor[r[5]], tipo: 'neutro' })
  if (r[9] === 'A' || r[11] === 'A') s.push({ texto: 'Sensível a preço', tipo: 'atencao' })
  if (r[13] === 'D' || r[4] === 'A') s.push({ texto: 'Precisa de alunos', tipo: 'atencao' })
  if (r[3] === 'B' || r[3] === 'C' || r[14] === 'A') s.push({ texto: 'Atende ou quer atender online', tipo: 'neutro' })
  if (r[15] === 'A') s.push({ texto: 'Quer começar já', tipo: 'ok' })
  if (r[15] === 'B') s.push({ texto: 'Quer testar', tipo: 'ok' })
  if (r[15] === 'D') s.push({ texto: 'Sem interesse agora', tipo: 'atencao' })
  const contato = { A: 'Prefere testar sozinho', B: 'Pediu demonstração por vídeo', C: 'Prefere WhatsApp', D: 'Quer material explicativo' } as const
  if (r[16]) s.push({ texto: contato[r[16]], tipo: r[16] === 'B' || r[16] === 'C' ? 'ok' : 'neutro' })
  return s
}

/** Só aceita letras válidas de perguntas que existem (dados do banco podem vir de uma versão antiga). */
export function limpar(bruto: unknown): Respostas {
  const r: Respostas = {}
  if (!bruto || typeof bruto !== 'object') return r
  for (const p of PERGUNTAS) {
    const v = (bruto as Record<string, unknown>)[String(p.numero)]
    if (typeof v === 'string' && (LETRAS as string[]).includes(v)) r[p.numero] = v as Letra
  }
  return r
}
