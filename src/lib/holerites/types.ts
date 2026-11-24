import type { Pendencia } from "./parse";

export type { Pendencia };

// ---- Tipo de holerite -------------------------------------------------------
// Um funcionário pode ter mais de um holerite no mesmo mês (ex.: o mensal e as
// parcelas do 13º). O `tipo` diferencia; a chave única é (func, competência, tipo).
export type TipoHolerite =
  | "MENSAL"
  | "DECIMO_TERCEIRO_1"
  | "DECIMO_TERCEIRO_2";

export const TIPOS_HOLERITE: { value: TipoHolerite; label: string }[] = [
  { value: "MENSAL", label: "Mensal" },
  { value: "DECIMO_TERCEIRO_1", label: "13º salário (1ª parcela)" },
  { value: "DECIMO_TERCEIRO_2", label: "13º salário (2ª parcela)" },
];

export function isTipoHolerite(v: unknown): v is TipoHolerite {
  return TIPOS_HOLERITE.some((t) => t.value === v);
}

export function rotuloTipo(tipo: string): string {
  return TIPOS_HOLERITE.find((t) => t.value === tipo)?.label ?? tipo;
}

/** Caminho do PDF no Storage. MENSAL mantém o padrão antigo (compatibilidade
 *  com os PDFs já enviados); os demais tipos ganham sufixo próprio. */
export function storageKeyHolerite(
  funcionarioId: string,
  competenciaYm: string, // "AAAA-MM"
  tipo: TipoHolerite
): string {
  return tipo === "MENSAL"
    ? `${funcionarioId}/${competenciaYm}.pdf`
    : `${funcionarioId}/${competenciaYm}__${tipo}.pdf`;
}

// Um funcionário do PDF já cruzado com rh_funcionarios e o estado atual.
export type FuncionarioPreview = {
  matricula: string;
  nome: string; // nome como veio no holerite
  cpf: string;
  paginas: number[]; // 0-based
  liquido: number | null;
  adiantamento: number | null;
  devolucao: number | null;
  funcionarioId: string | null;
  nomeSistema: string | null; // nome em rh_funcionarios
  statusSistema: string | null;
  matched: boolean; // achou em rh_funcionarios pela matrícula
  jaTemAcesso: boolean; // já existe portal_acessos
  // tipos de holerite que já existem para este funcionário NESTA competência.
  // O cliente compara com o tipo escolhido para avisar "vai substituir".
  tiposImportados: TipoHolerite[];
};

export type ArquivoPreview = {
  arquivo: string;
  erro?: string;
  obra: string | null;
  competencia: string | null; // "AAAA-MM-01"
  totalPaginas: number;
  funcionarios: FuncionarioPreview[];
  pendentes: Pendencia[];
};

export type ParsePreviewResposta = { arquivos: ArquivoPreview[] };

// ---- Importação (commit) ----
export type Decisao = { skip?: boolean; matricula?: string };
export type DecisoesArquivo = { funcionarios: Decisao[] };

export type AcessoCriado = {
  nome: string;
  matricula: string;
  usuario: string;
};

export type ErroImportacao = {
  arquivo: string;
  funcionario?: string;
  motivo: string;
};

export type ImportarResposta = {
  importados: number;
  pulados: number;
  acessos: AcessoCriado[];
  erros: ErroImportacao[];
};
