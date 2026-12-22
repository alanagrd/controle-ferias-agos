// Regras do módulo de Rescisões: tipos de desligamento, etapas do fluxo,
// documentos exigidos e prazos. Usado no servidor e no cliente.

export type TipoRescisao =
  | "sem_justa_causa"
  | "pedido_demissao"
  | "termino_experiencia"
  | "obra_certa"
  | "acordo"
  | "justa_causa"
  | "abandono";

export type AvisoPrevio = "indenizado" | "trabalhado" | "nao_se_aplica";

export type Etapa =
  | "analise_rh"
  | "pendencia_obra"
  | "aguardando_abandono"
  | "documentos_obra"
  | "calculo_rh"
  | "conferencia_obra"
  | "ajuste_rh"
  | "pagamento"
  | "assinatura_final"
  | "finalizacao_rh"
  | "concluida"
  | "cancelada";

export type DocTipo =
  | "aviso"
  | "aso"
  | "trct"
  | "extrato_fgts"
  | "recibo_ferias"
  | "comprovante_pagamento"
  | "docs_assinados"
  | "seguro_desemprego"
  | "anexo";

export const TIPOS: {
  id: TipoRescisao;
  label: string;
  sub: string;
  /** Nome do documento inicial que a obra sobe assinado (null = não tem). */
  docInicial: string | null;
  /** O sistema gera esse documento para a obra baixar. */
  gerado: boolean;
}[] = [
  {
    id: "sem_justa_causa",
    label: "Sem justa causa",
    sub: "Iniciativa da empresa",
    docInicial: "Aviso de dispensa assinado",
    gerado: true,
  },
  {
    id: "pedido_demissao",
    label: "Pedido de demissão",
    sub: "Carta do funcionário",
    docInicial: "Pedido de demissão assinado",
    gerado: false,
  },
  {
    id: "termino_experiencia",
    label: "Término de experiência",
    sub: "Fim do contrato de experiência",
    docInicial: null,
    gerado: false,
  },
  {
    id: "obra_certa",
    label: "Obra certa",
    sub: "Fim da obra ou da etapa contratada",
    docInicial: "Comunicado de dispensa assinado",
    gerado: true,
  },
  {
    id: "acordo",
    label: "Acordo (art. 484-A)",
    sub: "Comum acordo",
    docInicial: "Termo de acordo assinado",
    gerado: false,
  },
  {
    id: "justa_causa",
    label: "Justa causa",
    sub: "Exige advertências anexas",
    docInicial: "Comunicado de justa causa assinado",
    gerado: true,
  },
  {
    id: "abandono",
    label: "Abandono de emprego",
    sub: "Telegrama + 30 dias sem retorno",
    // No abandono, o documento inicial é o comprovante do telegrama enviado.
    docInicial: "Telegrama enviado",
    gerado: false,
  },
];

/** Dias de espera, contados da data do telegrama, para dar o abandono. */
export const DIAS_ABANDONO = 30;

/** Datas gravadas ao abrir/editar a solicitação. No abandono, a dispensa
 *  ainda não existe: fica prevista para telegrama + 30 e o D+10 só começa
 *  quando o RH confirmar o abandono. */
export function datasSolicitacao(b: { tipo?: string; dataDesligamento?: string; dataTelegrama?: string }):
  | { erro: string }
  | { data_desligamento: string; data_telegrama: string | null; prazo_pagamento: string | null } {
  const ok = (v?: string) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "");
  if (b.tipo === "abandono") {
    if (!ok(b.dataTelegrama)) return { erro: "Informe a data de envio do telegrama." };
    return { data_desligamento: dataAbandono(b.dataTelegrama!), data_telegrama: b.dataTelegrama!, prazo_pagamento: null };
  }
  if (!ok(b.dataDesligamento)) return { erro: "Informe a data da dispensa." };
  return { data_desligamento: b.dataDesligamento!, data_telegrama: null, prazo_pagamento: calcPrazoPagamento(b.dataDesligamento!) };
}

/** Data a partir da qual o abandono pode ser confirmado (telegrama + 30). */
export function dataAbandono(dataTelegrama: string): string {
  const d = parseData(dataTelegrama);
  d.setDate(d.getDate() + DIAS_ABANDONO);
  return isoData(d);
}

export function tipoInfo(t: string) {
  return TIPOS.find((x) => x.id === t) ?? TIPOS[0];
}

/** Seguro-desemprego só existe na dispensa sem justa causa. */
export function temSeguro(t: string): boolean {
  return t === "sem_justa_causa";
}

/** Tipos que não têm aviso prévio indenizado/trabalhado: o formulário já
 *  marca "Não se aplica" ao escolher. */
export function semAvisoPrevio(t: string): boolean {
  return ["pedido_demissao", "termino_experiencia", "obra_certa", "justa_causa", "abandono"].includes(t);
}

export const AVISO_LABEL: Record<AvisoPrevio, string> = {
  indenizado: "Indenizado",
  trabalhado: "Trabalhado",
  nao_se_aplica: "Não se aplica",
};

export const ETAPAS: Record<
  Etapa,
  { label: string; quem: "rh" | "obra" | null; ordem: number }
> = {
  analise_rh: { label: "Análise do RH", quem: "rh", ordem: 1 },
  pendencia_obra: { label: "Pendência na solicitação", quem: "obra", ordem: 1 },
  aguardando_abandono: { label: "Aguardando 30 dias (abandono)", quem: "rh", ordem: 2 },
  documentos_obra: { label: "Aviso assinado", quem: "obra", ordem: 2 },
  calculo_rh: { label: "Cálculo e TRCT", quem: "rh", ordem: 3 },
  conferencia_obra: { label: "Conferência da obra", quem: "obra", ordem: 4 },
  ajuste_rh: { label: "Ajustar rescisão (alteração pedida)", quem: "rh", ordem: 4 },
  pagamento: { label: "Pagamento", quem: "rh", ordem: 5 },
  assinatura_final: { label: "Assinatura dos documentos", quem: "obra", ordem: 6 },
  finalizacao_rh: { label: "Documentos finais", quem: "rh", ordem: 7 },
  concluida: { label: "Concluída", quem: null, ordem: 8 },
  cancelada: { label: "Cancelada", quem: null, ordem: 0 },
};

/** Com quem está a rescisão agora. Nas que vieram pelo link externo
 *  (ex.: Geosonda) não há usuário de obra: o RH faz também a parte da obra. */
export function quemAgora(r: { etapa: Etapa; origem?: string | null }): "rh" | "obra" | null {
  const q = ETAPAS[r.etapa].quem;
  return q === "obra" && r.origem === "link" ? "rh" : q;
}

/** Excluir a solicitação (ex.: a obra desistiu da dispensa). A obra só até
 *  entregar os documentos; depois disso o RH já calculou e só ele exclui. */
export function podeExcluir(etapa: Etapa, papel: "rh" | "obra"): boolean {
  if (papel === "rh") return etapa !== "concluida";
  return etapa === "analise_rh" || etapa === "pendencia_obra" || etapa === "documentos_obra" || etapa === "aguardando_abandono";
}

/** Etapa em que a solicitação nasce: a própria obra confere e já segue
 *  para colher a assinatura do aviso. Sem documento inicial, vai direto ao RH. */
export function etapaInicial(tipo: string): Etapa {
  if (tipo === "abandono") return "aguardando_abandono";
  return tipoInfo(tipo).docInicial ? "documentos_obra" : "calculo_rh";
}

/** Barra de etapas do detalhe. */
export function passos(tipo: string, zerada = false) {
  return [
    { label: "Solicitação", ordem: 1 },
    ...(tipo === "abandono"
      ? [{ label: "Telegrama e 30 dias", ordem: 2 }]
      : tipoInfo(tipo).docInicial
        ? [{ label: "Aviso assinado", ordem: 2 }]
        : []),
    { label: "Cálculo e TRCT", ordem: 3 },
    { label: "Conferência da obra", ordem: 4 },
    { label: zerada ? "Sem pagamento (zerada)" : "Pagamento", ordem: 5 },
    { label: "Assinatura final", ordem: 6 },
    { label: temSeguro(tipo) ? "ASO, FGTS e seguro" : tipo === "abandono" ? "FGTS" : "ASO e FGTS", ordem: 7 },
  ];
}

export const DOC_LABEL: Record<DocTipo, string> = {
  aviso: "Aviso de dispensa",
  aso: "ASO demissional",
  trct: "TRCT",
  extrato_fgts: "Extrato do FGTS",
  recibo_ferias: "Recibo de férias",
  comprovante_pagamento: "Comprovante de pagamento",
  docs_assinados: "Documentos assinados pelo funcionário",
  seguro_desemprego: "Guias do seguro-desemprego",
  anexo: "Outros anexos",
};

/** Nome do doc "aviso" conforme o tipo (pedido, termo, comunicado...). */
export function nomeDocInicial(tipo: string): string {
  return tipoInfo(tipo).docInicial?.replace(/ assinado$/, "") ?? "Aviso";
}

/** Quem pode anexar cada documento e em que etapa ele passa a ser exigido. */
export const DOC_REGRAS: Record<
  Exclude<DocTipo, "anexo" | "recibo_ferias">,
  { sigla: string; quem: "rh" | "obra"; ordem: number }
> = {
  aviso: { sigla: "AV", quem: "obra", ordem: 2 },
  aso: { sigla: "ASO", quem: "obra", ordem: 7 },
  trct: { sigla: "TR", quem: "rh", ordem: 3 },
  extrato_fgts: { sigla: "EF", quem: "rh", ordem: 7 },
  comprovante_pagamento: { sigla: "PG", quem: "rh", ordem: 5 },
  docs_assinados: { sigla: "AS", quem: "obra", ordem: 6 },
  seguro_desemprego: { sigla: "SD", quem: "rh", ordem: 7 },
};

export const DOCS_QUADRADOS = [
  "aviso",
  "trct",
  "comprovante_pagamento",
  "docs_assinados",
  "aso",
  "extrato_fgts",
  "seguro_desemprego",
] as const;

export type StatusDoc = "ok" | "pendente" | "futuro" | "na";

export function docAplica(doc: DocTipo, tipo: string): boolean {
  if (doc === "aviso") return !!tipoInfo(tipo).docInicial;
  if (doc === "seguro_desemprego") return temSeguro(tipo);
  // Abandono: o funcionário não aparece, não há exame demissional.
  if (doc === "aso") return tipo !== "abandono";
  return true;
}

/** ASO demissional dispensado: funcionário com menos de 3 meses de casa
 *  na data do desligamento. Ainda pode ser anexado, só não é obrigatório. */
export function asoDispensado(admissao: string | null | undefined, desligamento: string | null | undefined): boolean {
  if (!admissao || !desligamento) return false;
  const limite = parseData(admissao);
  limite.setMonth(limite.getMonth() + 3);
  return parseData(desligamento) < limite;
}

export function statusDoc(
  doc: (typeof DOCS_QUADRADOS)[number],
  tipo: string,
  etapa: Etapa,
  temArquivo: boolean,
  semAso = false,
  zerada = false
): StatusDoc {
  if (!docAplica(doc, tipo)) return "na";
  if (temArquivo) return "ok";
  if (doc === "aso" && semAso) return "na";
  if (doc === "comprovante_pagamento" && zerada) return "na";
  if (etapa === "concluida") return "ok";
  if (etapa === "cancelada") return "futuro";
  return ETAPAS[etapa].ordem >= DOC_REGRAS[doc].ordem ? "pendente" : "futuro";
}

/** Documentos que precisam existir para sair de cada etapa. */
export function exigidosParaAvancar(etapa: Etapa, tipo: string, semAso = false): DocTipo[] {
  switch (etapa) {
    case "documentos_obra":
    case "aguardando_abandono":
      return docAplica("aviso", tipo) ? ["aviso"] : [];
    case "calculo_rh":
    case "ajuste_rh":
      return ["trct"];
    case "pagamento":
      return ["comprovante_pagamento"];
    case "assinatura_final":
      return ["docs_assinados"];
    case "finalizacao_rh": {
      // ASO e extrato do FGTS só são cobrados no fim, para não travar o andamento.
      const l: DocTipo[] = semAso || !docAplica("aso", tipo) ? [] : ["aso"];
      l.push("extrato_fgts");
      if (temSeguro(tipo)) l.push("seguro_desemprego");
      return l;
    }
    default:
      return [];
  }
}

export const HORAS_CAMPOS = [
  { key: "he50", label: "Horas extras 50%" },
  { key: "he60", label: "Horas extras 60%" },
  { key: "he70", label: "Horas extras 70%" },
  { key: "he100", label: "Horas extras 100%" },
  { key: "ad_noturno", label: "Adicional noturno" },
  { key: "faltas", label: "Faltas" },
  { key: "atrasos", label: "Atrasos" },
] as const;

export type Horas = Partial<Record<(typeof HORAS_CAMPOS)[number]["key"], number>>;
export type ItemBD = { tipo: "beneficio" | "desconto"; descricao: string; valor: number };

export const DEVOLUCAO_ITENS = [
  { key: "epi", label: "EPI" },
  { key: "cracha", label: "Crachá" },
  { key: "ferramentas", label: "Ferramentas" },
  { key: "uniforme", label: "Uniforme" },
] as const;

/** "1.234,56" ou "89.90" → número. */
export function numeroBr(v: unknown): number {
  const t = String(v ?? "").trim();
  const n = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(n) || 0;
}

/** Normaliza horas, benefícios/descontos e devolução vindos do formulário. */
export function limparLancamentos(b: {
  horas?: Record<string, unknown>;
  itens?: { tipo?: string; descricao?: string; valor?: unknown }[];
  devolucao?: Record<string, unknown>;
}): { horas: Horas; itens: ItemBD[]; devolucao: Record<string, boolean> } {
  const horas: Horas = {};
  for (const c of HORAS_CAMPOS) {
    const n = Number(String(b.horas?.[c.key] ?? "").replace(",", "."));
    if (Number.isFinite(n) && n > 0) horas[c.key] = Math.round(n * 100) / 100;
  }
  const itens: ItemBD[] = (Array.isArray(b.itens) ? b.itens : [])
    .slice(0, 50)
    .map((i) => ({
      tipo: (i.tipo === "beneficio" ? "beneficio" : "desconto") as ItemBD["tipo"],
      descricao: String(i.descricao ?? "").trim().slice(0, 200),
      valor: Math.round(numeroBr(i.valor) * 100) / 100 || 0,
    }))
    .filter((i) => i.descricao || i.valor);
  const devolucao: Record<string, boolean> = {};
  for (const d of DEVOLUCAO_ITENS) if (b.devolucao?.[d.key]) devolucao[d.key] = true;
  return { horas, itens, devolucao };
}

export const ALTERACAO_CATEGORIAS = [
  "Horas extras",
  "Faltas",
  "Benefícios",
  "Descontos",
  "Datas",
  "Outro",
];

// ---------- datas ----------

/** "YYYY-MM-DD" → Date local sem deslocar o fuso. */
export function parseData(v: string): Date {
  const [y, m, d] = v.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoData(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fmtData(v: string | null | undefined): string {
  if (!v) return "—";
  const d = parseData(v);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export function fmtDataHora(v: string | null | undefined): string {
  if (!v) return "—";
  return new Date(v).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Art. 477 §6º: pagamento até 10 dias corridos do término do contrato. */
export function calcPrazoPagamento(dataDesligamento: string): string {
  const d = parseData(dataDesligamento);
  d.setDate(d.getDate() + 10);
  return isoData(d);
}

/** Data prevista para pagar: o D+10, antecipado para a sexta quando cai no
 *  sábado ou domingo (não há expediente bancário/RH no fim de semana). */
export function pagamentoPrevisto(prazoPagamento: string): string {
  const d = parseData(prazoPagamento);
  const dia = d.getDay();
  if (dia === 6) d.setDate(d.getDate() - 1);
  if (dia === 0) d.setDate(d.getDate() - 2);
  return isoData(d);
}

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export function diaSemana(v: string): string {
  return DIAS_SEMANA[parseData(v).getDay()];
}

/** "18/12/2026 (sex)" — com aviso quando o D+10 caiu no fim de semana. */
export function fmtPagamento(prazoPagamento: string | null | undefined, comAviso = true): string {
  if (!prazoPagamento) return "—";
  const p = pagamentoPrevisto(prazoPagamento);
  let t = `${fmtData(p)} (${diaSemana(p)})`;
  if (comAviso && p !== prazoPagamento.slice(0, 10))
    t += ` — o D+10 cai ${diaSemana(prazoPagamento) === "sáb" ? "no sábado" : "no domingo"} ${fmtData(prazoPagamento).slice(0, 5)}`;
  return t;
}

/** Data de hoje no fuso de Brasília (o servidor roda em UTC). */
export function hojeBrasilia(agora = new Date()): Date {
  const [y, m, d] = agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Prazo de conferência da obra: 2 dias úteis (seg–sex), até o fim do dia.
 *  Nunca passa do prazo de pagamento: fica no máximo na véspera do D+10, para
 *  sobrar tempo de pagar; se a véspera já passou, vence hoje. */
export function calcPrazoConferencia(prazoPagamento: string | null, agora = new Date()): Date {
  const hoje = hojeBrasilia(agora);
  const d = new Date(hoje);
  let uteis = 0;
  while (uteis < 2) {
    d.setDate(d.getDate() + 1);
    const dia = d.getDay();
    if (dia !== 0 && dia !== 6) uteis++;
  }
  if (prazoPagamento) {
    const vespera = parseData(pagamentoPrevisto(prazoPagamento));
    vespera.setDate(vespera.getDate() - 1);
    const limite = vespera < hoje ? hoje : vespera;
    if (limite < d) d.setTime(limite.getTime());
  }
  return new Date(`${isoData(d)}T23:59:00-03:00`);
}

/** Diferença em dias corridos entre hoje e a data (negativo = vencido). */
export function diasAte(v: string): number {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((parseData(v).getTime() - hoje.getTime()) / 86400000);
}

export function fmtMoeda(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function fmtHoras(n: number | undefined): string {
  if (!n) return "—";
  return `${String(n).replace(".", ",")} h`;
}

export type RescisaoRow = {
  id: string;
  funcionario_id: string | null;
  func_nome: string;
  func_codigo: string | null;
  func_cargo: string | null;
  func_obra: string | null;
  func_cliente: string | null;
  func_admissao: string | null;
  tipo: TipoRescisao;
  aviso_previo: AvisoPrevio;
  data_desligamento: string;
  motivo: string | null;
  horas: Horas;
  itens: ItemBD[];
  devolucao: Record<string, boolean>;
  observacoes: string | null;
  etapa: Etapa;
  pendencia: string | null;
  prazo_pagamento: string | null;
  prazo_conferencia: string | null;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  solicitante_email: string | null;
  origem: "portal" | "link";
  data_telegrama: string | null;
  /** TRCT sem valor a pagar: não tem comprovante e pula o pagamento. */
  zerada: boolean;
  responsavel_rh_nome: string | null;
  criado_em: string;
  atualizado_em: string;
  concluida_em: string | null;
};

export type DocumentoRow = {
  id: string;
  rescisao_id: string;
  tipo: DocTipo;
  versao: number;
  ativo: boolean;
  storage_path: string;
  nome_arquivo: string;
  tamanho: number | null;
  enviado_por: string | null;
  enviado_por_nome: string | null;
  criado_em: string;
};

export type EventoRow = {
  id: string;
  user_nome: string | null;
  papel: "rh" | "obra" | "sistema" | null;
  acao: string;
  mensagem: string | null;
  criado_em: string;
};

/** Paga assim que o comprovante de pagamento é anexado, mesmo antes de
 *  alguém avançar a etapa. */
export function estaPago(etapa: Etapa, temComprovante: boolean, zerada = false): boolean {
  if (etapa === "cancelada") return false;
  if (zerada) return temComprovante;
  return temComprovante || ["assinatura_final", "finalizacao_rh", "concluida"].includes(etapa);
}

/** Etapas em que o RH pode marcar (ou desmarcar) a rescisão como zerada. */
export function podeZerar(etapa: Etapa): boolean {
  return ["calculo_rh", "ajuste_rh", "conferencia_obra", "pagamento"].includes(etapa);
}

/** Zerada: o D+10 continua valendo para entregar os documentos assinados. */
export function aguardaAssinaturaZerada(etapa: Etapa, zerada: boolean): boolean {
  return zerada && (podeZerar(etapa) || etapa === "assinatura_final");
}

/** Situação de prazo para destacar no painel. */
export function alertaPrazo(
  r: Pick<RescisaoRow, "etapa" | "prazo_pagamento" | "prazo_conferencia"> & { data_telegrama?: string | null; zerada?: boolean },
  temComprovante = false
): {
  texto: string;
  nivel: "ok" | "atencao" | "risco" | "neutro";
} {
  if (r.etapa === "aguardando_abandono") {
    if (!r.data_telegrama) return { texto: "Falta a data do telegrama", nivel: "atencao" };
    const dias = diasAte(dataAbandono(r.data_telegrama));
    if (dias <= 0) return { texto: "Confirmar abandono", nivel: "risco" };
    return { texto: `Abandono em ${dias} dia${dias === 1 ? "" : "s"}`, nivel: dias <= 3 ? "atencao" : "neutro" };
  }
  if (r.etapa === "concluida") return { texto: "Concluída", nivel: "neutro" };
  if (r.etapa === "cancelada") return { texto: "Cancelada", nivel: "neutro" };
  const pagou = estaPago(r.etapa, temComprovante, r.zerada);
  if (r.etapa === "conferencia_obra" && r.prazo_conferencia) {
    const dias = diasAte(r.prazo_conferencia.slice(0, 10));
    const txt =
      dias < 0 ? "Conferência atrasada" : dias === 0 ? "Conferir hoje" : dias === 1 ? "Conferir até amanhã" : `Conferir até ${fmtData(r.prazo_conferencia)}`;
    const pg = r.prazo_pagamento && !pagou && !r.zerada ? diasAte(pagamentoPrevisto(r.prazo_pagamento)) : null;
    const extra = pg === null || pg > 1 ? "" : pg < 0 ? " · pagamento vencido" : pg === 0 ? " · pagamento vence hoje" : " · pagamento vence amanhã";
    return { texto: txt + extra, nivel: dias <= 1 || (pg !== null && pg <= 1) ? "risco" : "atencao" };
  }
  if (r.zerada && !pagou) return { texto: "Sem valor a pagar", nivel: "ok" };
  if (r.prazo_pagamento && !pagou) {
    const dias = diasAte(pagamentoPrevisto(r.prazo_pagamento));
    if (dias < 0) return { texto: `Pagamento vencido há ${-dias} dia${dias === -1 ? "" : "s"}`, nivel: "risco" };
    if (dias === 0) return { texto: "Pagamento vence hoje", nivel: "risco" };
    if (dias === 1) return { texto: "Pagamento vence amanhã", nivel: "risco" };
    return { texto: `Faltam ${dias} dias`, nivel: dias <= 3 ? "atencao" : "ok" };
  }
  if (pagou) return { texto: "Pago", nivel: "ok" };
  return { texto: "—", nivel: "neutro" };
}
