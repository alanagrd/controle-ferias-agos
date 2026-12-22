import * as XLSX from "xlsx";

/**
 * Uma linha de apontamento extraída da planilha de ponto de uma obra.
 * Layout idêntico ao VT_RIO.xlsx (mesma planilha que os admins de obra
 * recebem já preenchida com os dados do VT, só adicionam o apontamento) —
 * mapeamento de campos confirmado contra a skill `sincronizar-apontamento`,
 * que já fazia essa mesma sincronização manualmente antes do módulo existir:
 *
 *   V. Unitario        -> valorDiario (só atualiza se vier diferente)
 *   Sabados             -> diasReembolso (qtd de dias, apenas informativo)
 *   Total M.A           -> valorReembolso (VALOR de reembolso VT — a planilha já
 *                          calcula, então usamos direto, sem multiplicar por dias)
 *   QTD Desc VT         -> diasDesconto (qtd de dias, apenas informativo)
 *   Valor Desc VT       -> valorDesconto (VALOR de desconto VT — usado direto)
 *   Vr 277              -> vrValor (sempre sobrescreve)
 *   50% / 70% / 100%    -> horas extras
 *   Faltas / Desc.DSR / Ad.Not / Premio -> apontamento
 *
 * O matching de cabeçalho é por substring/normalização, não por posição
 * fixa, já que a planilha que os admins preenchem mensalmente pode variar
 * ligeiramente de layout.
 */
export type LinhaApontamento = {
  matricula: string;
  /** Obra (centro de custo) da linha, como vem no arquivo — usada para
   *  desempatar quando a mesma matrícula aparece em 2 obras (transferência). */
  obra: string | null;
  valorDiario: number | null;
  /** Qtd de dias úteis de VT (coluna Qtd) — o banco recalcula valor_total. */
  dias: number;
  diasReembolso: number;
  diasDesconto: number;
  /** Valor de reembolso VT já calculado na planilha (coluna Total M.A). */
  valorReembolso: number;
  /** Valor de desconto VT já calculado na planilha (coluna Valor Desc VT). */
  valorDesconto: number;
  vrValor: number | null;
  /** Reembolso de VR ao funcionário (coluna Vr M.A 274). */
  reembolsoVr: number;
  h50: number;
  h60: number;
  h70: number;
  h100: number;
  faltas: number;
  dsr: number;
  adNot: number;
  premio: number;
  /** HE PAUSA (evento 140) — só aparece no layout Geosonda. */
  hePausa: number;
  /** ATRASO (evento 558) — só aparece no layout Geosonda. */
  atraso: number;
  /** H.PRÊMIO 50% (evento 020) — só aparece no layout Geosonda. */
  hPremio50: number;
  /** Valor da Cesta Básica (R$) — coluna "Cesta Básica" da planilha. */
  cestaBasica: number | null;
};

function normalizaHeader(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

type CampoNumerico = Exclude<keyof LinhaApontamento, "matricula" | "obra">;

/** Layout da planilha de ponto. "rio" é o padrão histórico (VT_RIO); "geosonda"
 *  tem eventos de folha próprios (140/558/020) e casa colunas pelo código do
 *  evento embutido no cabeçalho, já que "H.PRÊMIO 50%" colidiria com "50%". */
export type ModoApontamento = "rio" | "geosonda";

const HEADER_MATCHERS: Partial<Record<CampoNumerico, (c: string) => boolean>> = {
  valorDiario: (c) => c.includes("vunitario"),
  dias: (c) => c === "qtd",
  diasReembolso: (c) => c.includes("sabados"),
  diasDesconto: (c) => c.includes("qtddescvt"),
  valorReembolso: (c) => c.includes("totalma"),
  valorDesconto: (c) => c.includes("valordescvt"),
  vrValor: (c) => /^vr\d*$/.test(c),
  // "Vr M.A 274" = reembolso de VR (obra); exclui "Vr M.A 904 AGOS".
  reembolsoVr: (c) => c.includes("vrma") && !c.includes("agos"),
  h50: (c) => c.includes("50"),
  h60: (c) => c.includes("60"),
  h70: (c) => c.includes("70"),
  h100: (c) => c.includes("100"),
  faltas: (c) => c.includes("faltas") || c.includes("falta"),
  dsr: (c) => c.includes("descdsr") || c.includes("dsr") || c.includes("descontodsr"),
  adNot: (c) => c.includes("adnot") || c.includes("adicionalnoturno") || c.includes("adnoturno"),
  premio: (c) => c.includes("premio") || c.includes("premios"),
  cestaBasica: (c) => c.includes("cesta"),
};

// Geosonda: os cabeçalhos trazem o código do evento (ex.: "50%\n150",
// "HE PAUSA\n140", "H.PREMIO 50%\n020"), então casamos pelo código — isso
// evita a colisão de "H.PRÊMIO 50%" com "50%"/"Prêmio" do matcher RIO.
// A coluna "Deebito" (débito, sempre 0) e "Chamada Débitos" são ignoradas.
const HEADER_MATCHERS_GEOSONDA: Partial<Record<CampoNumerico, (c: string) => boolean>> = {
  valorDiario: (c) => c.includes("vunitario"),
  dias: (c) => c === "qtd",
  diasReembolso: (c) => c.includes("sabados"),
  diasDesconto: (c) => c.includes("qtddescvt"),
  valorReembolso: (c) => c.includes("totalma") || c.includes("271"),
  valorDesconto: (c) => c.includes("valordescvt") || c.includes("903"),
  // A coluna "Reembolso 901" NÃO é mapeada de propósito: o 901 vem dos
  // lançamentos avulsos (cards) do mês; importá-la aqui duplicaria.
  faltas: (c) => c.includes("falta") || c.includes("553"),
  h50: (c) => c.includes("150"),
  h60: (c) => c.includes("151"),
  h100: (c) => c.includes("153"),
  hePausa: (c) => c.includes("hepausa") || c.includes("140"),
  adNot: (c) => c.includes("adnot") || c.includes("184"),
  atraso: (c) => c.includes("atraso") || c.includes("558"),
  hPremio50: (c) => c.includes("hpremio") || c.includes("020"),
};

const MATRICULA_ALIASES = ["matr", "matricula"];

const MES_NOMES = [
  "janeiro", "fevereiro", "marco", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function normalizaNomeAba(s: string): string {
  return normalizaHeader(s);
}

/** Escolhe qual aba do arquivo ler. Prioriza a aba cujo nome bate com a
 * competência informada (ex.: "PARA SETEMBRO 2026" para mes=9, ano=2026) —
 * importante porque arquivos como o VT_RIO.xlsx mestre têm uma aba por mês
 * desde 2023, e a primeira aba do arquivo é sempre a mais antiga. Se não
 * achar um nome batendo exatamente, varre de trás pra frente (mais recente
 * primeiro) procurando a primeira aba com um cabeçalho de matrícula válido. */
function escolheAba(
  wb: XLSX.WorkBook,
  competenciaHint?: { ano: number; mes: number }
): { nomeAba: string; sheet: XLSX.WorkSheet } {
  const nomes = wb.SheetNames;

  if (competenciaHint) {
    const alvo = normalizaNomeAba(
      `${MES_NOMES[competenciaHint.mes - 1]}${competenciaHint.ano}`
    );
    const encontrada = nomes.find((n) => normalizaNomeAba(n).includes(alvo));
    if (encontrada) {
      return { nomeAba: encontrada, sheet: wb.Sheets[encontrada] };
    }
  }

  // fallback: varre de trás pra frente (mais recente primeiro) até achar
  // uma aba com cabeçalho de matrícula reconhecível nas primeiras 20 linhas
  for (let i = nomes.length - 1; i >= 0; i--) {
    const sheet = wb.Sheets[nomes[i]];
    const raw: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: null,
      range: 0,
    });
    const temMatr = raw.slice(0, 20).some((row) => {
      if (!row) return false;
      return row.some(
        (c) => c != null && MATRICULA_ALIASES.includes(normalizaHeader(String(c)))
      );
    });
    if (temMatr) return { nomeAba: nomes[i], sheet };
  }

  // nada encontrado — devolve a primeira aba mesmo, o erro de "matrícula
  // não encontrada" já cobre esse caso de forma clara pro usuário
  return { nomeAba: nomes[0], sheet: wb.Sheets[nomes[0]] };
}

/** Lê a aba mais adequada do arquivo (ver `escolheAba`) e localiza a linha
 * de cabeçalho por conter uma coluna de matrícula reconhecível (não assume
 * posição fixa, já que cada obra pode ter linhas de título antes do
 * cabeçalho). */
export async function parseApontamentoXlsx(
  file: File,
  competenciaHint?: { ano: number; mes: number },
  modo: ModoApontamento = "rio"
): Promise<{
  linhas: LinhaApontamento[];
  avisos: string[];
  colunasEncontradas: Partial<Record<CampoNumerico, boolean>>;
  abaLida: string;
}> {
  const matchers =
    modo === "geosonda" ? HEADER_MATCHERS_GEOSONDA : HEADER_MATCHERS;
  const campos = Object.keys(matchers) as CampoNumerico[];

  const buf = await file.arrayBuffer();
  // cellFormula + sheetStubs: sem sheetStubs o SheetJS descarta a célula de
  // fórmula quando ela não tem valor em cache (<f> sem <v>), e não daria pra ler
  // a fórmula depois. Com sheetStubs ela vem como { t:"z", f:"...", v:0 } — o que
  // preserva o acesso a `.f` sem alterar o resultado do sheet_to_json das demais
  // células (verificado: 0 diferença no raw de uma planilha já calculada).
  const wb = XLSX.read(buf, {
    type: "array",
    cellFormula: true,
    sheetStubs: true,
  });
  const { nomeAba, sheet } = escolheAba(wb, competenciaHint);
  const raw: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: null,
  });

  const avisos: string[] = [];

  let headerRowIdx = -1;
  let colMap: Partial<Record<CampoNumerico, number>> = {};
  let matrIdxFinal = -1;
  let obraIdxFinal = -1;

  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const row = raw[i];
    if (!row) continue;
    const normalized = row.map((c) => (c == null ? "" : normalizaHeader(String(c))));
    const matrIdx = normalized.findIndex((c) => MATRICULA_ALIASES.includes(c));
    if (matrIdx === -1) continue;

    const map: Partial<Record<CampoNumerico, number>> = {};
    campos.forEach((key) => {
      const matcher = matchers[key];
      if (!matcher) return;
      const idx = normalized.findIndex((c) => matcher(c));
      if (idx !== -1) map[key] = idx;
    });

    headerRowIdx = i;
    colMap = map;
    matrIdxFinal = matrIdx;
    obraIdxFinal = normalized.findIndex((c) => c === "obra");
    break;
  }

  if (headerRowIdx === -1) {
    return {
      linhas: [],
      avisos: [
        `Não encontrei uma coluna de matrícula (Matr/Matrícula) nas primeiras 20 linhas da aba "${nomeAba}".`,
      ],
      colunasEncontradas: {},
      abaLida: nomeAba,
    };
  }

  const faltando = campos.filter((k) => colMap[k] === undefined);
  if (faltando.length > 0) {
    avisos.push(
      `Colunas não encontradas (tratadas como zero/em branco): ${faltando.join(", ")}.`
    );
  }

  const num = (v: unknown): number => {
    if (v == null || v === "") return 0;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };

  const numOuNull = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };

  // --- Leitura anti-fórmula ---------------------------------------------------
  // A planilha calcula reembolso/desconto por fórmula na célula de VALOR. Em
  // geral é "= V.Unitário × dias", mas há casos legítimos diferentes (ex.:
  // reembolso fixo de R$20 por sábado, "=20*H8", para quem tem V.Unitário 400).
  // Quando o arquivo é salvo sem o cache de cálculo (script/LibreOffice), o
  // valor chega vazio. Antes assumíamos sempre qtd × unitário, o que errava o
  // caso do R$20. Agora lemos a fórmula real da célula e avaliamos o produto;
  // só caímos no qtd × unitário quando não há fórmula avaliável.
  type CelulaXlsx = { v?: unknown; f?: unknown };
  const refOrigem = sheet["!ref"]
    ? XLSX.utils.decode_range(sheet["!ref"]).s
    : { r: 0, c: 0 };
  const valorDaCelula = (addr: string): number | null => {
    const cell = sheet[addr] as unknown as CelulaXlsx | undefined;
    if (!cell || cell.v == null) return null;
    if (typeof cell.v === "number") return cell.v;
    const n = Number(String(cell.v).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  // Avalia apenas fórmulas que são um produto de células e/ou números
  // (ex.: "=20*H8", "=E8*H8"). Qualquer outra forma devolve null.
  const avaliaProduto = (formula: string): number | null => {
    const expr = formula.replace(/^=/, "").trim();
    if (!expr || /[+\-/()%^:,&<>="]/.test(expr)) return null;
    let acc = 1;
    for (const tokRaw of expr.split("*")) {
      const tok = tokRaw.trim();
      if (!tok) return null;
      if (/^\$?[A-Za-z]{1,3}\$?\d+$/.test(tok)) {
        const v = valorDaCelula(tok.replace(/\$/g, "").toUpperCase());
        if (v == null) return null;
        acc *= v;
      } else {
        const n = Number(tok.replace(",", "."));
        if (!Number.isFinite(n)) return null;
        acc *= n;
      }
    }
    return Math.round(acc * 100) / 100;
  };
  // Valor recomposto a partir da fórmula da célula do campo, na linha `i` do raw.
  const valorPorFormula = (
    linhaRawIdx: number,
    campo: CampoNumerico
  ): number | null => {
    const col = colMap[campo];
    if (col == null) return null;
    const addr = XLSX.utils.encode_cell({
      r: refOrigem.r + linhaRawIdx,
      c: refOrigem.c + col,
    });
    const cell = sheet[addr] as unknown as CelulaXlsx | undefined;
    if (!cell || typeof cell.f !== "string") return null;
    return avaliaProduto(cell.f);
  };

  const linhas: LinhaApontamento[] = [];
  let recompostosReembolso = 0;
  let recompostosDesconto = 0;
  for (let i = headerRowIdx + 1; i < raw.length; i++) {
    const row = raw[i];
    if (!row) continue;
    const matrRaw = row[matrIdxFinal];
    if (matrRaw == null || String(matrRaw).trim() === "") continue;
    if (!/^\d+$/.test(String(matrRaw).trim())) continue; // descarta linhas de rodapé/total

    const valorDiarioLinha =
      colMap.valorDiario != null ? numOuNull(row[colMap.valorDiario]) : null;
    const diasReembolsoLinha =
      colMap.diasReembolso != null ? num(row[colMap.diasReembolso]) : 0;
    const diasDescontoLinha =
      colMap.diasDesconto != null ? num(row[colMap.diasDesconto]) : 0;
    let valorReembolsoLinha =
      colMap.valorReembolso != null ? num(row[colMap.valorReembolso]) : 0;
    let valorDescontoLinha =
      colMap.valorDesconto != null ? num(row[colMap.valorDesconto]) : 0;

    // Fallback anti-fórmula: as colunas de VALOR (Total M.A / Valor Desc VT)
    // normalmente são fórmula na planilha. Quando o arquivo chega sem o cache de
    // cálculo do Excel (ex.: gerado por script/LibreOffice), o leitor de xlsx
    // devolve a célula vazia e o valor entraria como 0, apesar de qtd e unitário
    // virem preenchidos. Nesse caso lemos a FÓRMULA real da célula e avaliamos o
    // produto (`valorPorFormula`) — assim respeitamos casos legítimos como
    // "=20*H" (reembolso fixo de R$20) em vez de assumir sempre V.Unitário × qtd.
    // Só quando não há fórmula avaliável caímos no qtd × unitário. Só age quando
    // o valor veio zerado, então não altera planilhas que já trazem o valor pronto.
    if (valorReembolsoLinha === 0 && diasReembolsoLinha > 0) {
      const porFormula = valorPorFormula(i, "valorReembolso");
      if (porFormula != null) {
        valorReembolsoLinha = porFormula;
        recompostosReembolso++;
      } else if (valorDiarioLinha) {
        valorReembolsoLinha =
          Math.round(diasReembolsoLinha * valorDiarioLinha * 100) / 100;
        recompostosReembolso++;
      }
    }
    if (valorDescontoLinha === 0 && diasDescontoLinha > 0) {
      const porFormula = valorPorFormula(i, "valorDesconto");
      if (porFormula != null) {
        valorDescontoLinha = porFormula;
        recompostosDesconto++;
      } else if (valorDiarioLinha) {
        valorDescontoLinha =
          Math.round(diasDescontoLinha * valorDiarioLinha * 100) / 100;
        recompostosDesconto++;
      }
    }

    linhas.push({
      matricula: String(matrRaw).trim(),
      obra:
        obraIdxFinal >= 0
          ? String(row[obraIdxFinal] ?? "").trim() || null
          : null,
      valorDiario: valorDiarioLinha,
      dias: colMap.dias != null ? num(row[colMap.dias]) : 0,
      diasReembolso: diasReembolsoLinha,
      diasDesconto: diasDescontoLinha,
      // Valores de reembolso/desconto vêm prontos da planilha; quando a coluna
      // de valor vier vazia (fórmula sem cache) usamos o fallback acima.
      valorReembolso: valorReembolsoLinha,
      valorDesconto: valorDescontoLinha,
      vrValor: colMap.vrValor != null ? numOuNull(row[colMap.vrValor]) : null,
      reembolsoVr: colMap.reembolsoVr != null ? num(row[colMap.reembolsoVr]) : 0,
      h50: colMap.h50 != null ? num(row[colMap.h50]) : 0,
      h60: colMap.h60 != null ? num(row[colMap.h60]) : 0,
      h70: colMap.h70 != null ? num(row[colMap.h70]) : 0,
      h100: colMap.h100 != null ? num(row[colMap.h100]) : 0,
      faltas: colMap.faltas != null ? num(row[colMap.faltas]) : 0,
      dsr: colMap.dsr != null ? num(row[colMap.dsr]) : 0,
      adNot: colMap.adNot != null ? num(row[colMap.adNot]) : 0,
      premio: colMap.premio != null ? num(row[colMap.premio]) : 0,
      hePausa: colMap.hePausa != null ? num(row[colMap.hePausa]) : 0,
      atraso: colMap.atraso != null ? num(row[colMap.atraso]) : 0,
      hPremio50: colMap.hPremio50 != null ? num(row[colMap.hPremio50]) : 0,
      cestaBasica: colMap.cestaBasica != null ? numOuNull(row[colMap.cestaBasica]) : null,
    });
  }

  if (recompostosReembolso > 0 || recompostosDesconto > 0) {
    const partes: string[] = [];
    if (recompostosDesconto > 0) partes.push(`${recompostosDesconto} desconto(s)`);
    if (recompostosReembolso > 0) partes.push(`${recompostosReembolso} reembolso(s)`);
    avisos.push(
      `Valor de ${partes.join(" e ")} de VT recomposto a partir da planilha ` +
        `(coluna de valor vazia — fórmula sem cálculo salvo no arquivo; ` +
        `usei a fórmula da célula, ou qtd × unitário quando não havia fórmula).`
    );
  }

  return {
    linhas,
    avisos,
    colunasEncontradas: {
      valorDiario: colMap.valorDiario !== undefined,
      dias: colMap.dias !== undefined,
      diasReembolso: colMap.diasReembolso !== undefined,
      diasDesconto: colMap.diasDesconto !== undefined,
      valorReembolso: colMap.valorReembolso !== undefined,
      valorDesconto: colMap.valorDesconto !== undefined,
      vrValor: colMap.vrValor !== undefined,
      hePausa: colMap.hePausa !== undefined,
      atraso: colMap.atraso !== undefined,
      hPremio50: colMap.hPremio50 !== undefined,
    },
    abaLida: nomeAba,
  };
}
