/**
 * Gera a planilha de VT (formato "VT RIO.xlsx") para enviar aos ADMs das obras
 * preencherem o apontamento do mês. Reproduz o layout original:
 * - mesmos cabeçalhos (o parser de reimportação em importacao-vt.ts casa por
 *   esses nomes — NÃO alterar sem ajustar lá);
 * - cabeçalho azul-escuro, filtros (autofilter), painel congelado, larguras;
 * - fórmulas de Total VT / Total M.A / Valor Desc VT (só p/ a obra visualizar —
 *   a reimportação lê as colunas cruas, não os totais);
 * - colunas que a obra preenche destacadas em âmbar claro.
 *
 * Pré-preenchido pelo sistema: Cod(—), Obra, Matr, Nome, V.Unitário, Qtd(dias),
 * VR e Cesta. O resto do apontamento fica em branco/destacado.
 */
import type ExcelJS from "exceljs";

export type LinhaPlanilhaVt = {
  cod: string | null;
  obra: string | null;
  matricula: string | null; // não-padded, ex.: "3787"
  nome: string;
  valorDiario: number | null;
  dias: number | null;
  vr: number | null;
  cesta: number | null;
  /** Reembolso VT avulso (evento 901) — vem do sistema, não da obra. */
  reembolsoVt: number | null;
  /** Reembolso VR avulso (Vr M.A 904 AGOS) — vem do sistema, não da obra. */
  reembolsoVr: number | null;
};

const MES_NOMES = [
  "JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO",
  "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO",
];

// Cabeçalhos EXATOS da planilha original (24 colunas, A..X).
const HEADERS = [
  "Cod", "Obra", "Matr", "Nome", "Coluna1", "V. Unitario", "Qtd",
  "Total VT  276", "Sabados", "Total M.A  271", "QTD Desc  VT",
  "Valor Desc  VT 903", "Reembolso  901", "Vr  277", "Cesta  278 ",
  "Vr M.A  274", "Vr M.A  904 AGOS", "50%  150", "60%  151", "70%  146",
  "100%  153", "Faltas  553", "Desc. DSR  191", "Ad.Not  184", "Premio  909",
];

const WIDTHS = [
  11, 25, 11, 40, 12, 14, 9, 16, 10, 16, 11, 16, 16, 14, 16, 14, 16, 10, 10, 10,
  10, 10, 12, 10, 10,
];

const AZUL = "FF203864";
const AMBAR = "FFFFF3D6";

// 1-based: colunas monetárias / de dias / preenchidas pela obra.
const COLS_MOEDA = new Set([6, 8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);
const COLS_INT = new Set([7, 9, 11]);
// Colunas que a obra preenche (destaque âmbar). M(13)=Reembolso 901 e
// Q(17)=Vr M.A 904 AGOS saem preenchidas pelo sistema, então não entram aqui.
const COLS_PREENCHER = new Set([7, 9, 11, 16, 18, 19, 20, 21, 22, 23, 24, 25]);

function bordaFina(): Partial<ExcelJS.Borders> {
  const s = { style: "thin" as const, color: { argb: "FFD9D9D9" } };
  return { top: s, left: s, bottom: s, right: s };
}

export async function construirPlanilhaVtBuffer(
  ano: number,
  mes: number,
  linhas: LinhaPlanilhaVt[]
): Promise<ArrayBuffer> {
  const ExcelJSmod = (await import("exceljs")).default;
  const wb = new ExcelJSmod.Workbook();
  const nomeAba = `PARA ${MES_NOMES[mes - 1]} ${ano}`;
  const ws = wb.addWorksheet(nomeAba, {
    views: [{ state: "frozen", xSplit: 4, ySplit: 6 }],
  });

  WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const last = 6 + Math.max(linhas.length, 1);

  // --- Totais no topo ---
  const totais: [string, string, boolean][] = [
    ["TOTAL FUNCIONÁRIOS", `COUNTA(D7:D${last})`, false],
    ["TOTAL VALE TRANSPORTE", `SUM(H7:H${last})`, true],
    ["TOTAL REEMBOLSO VT", `SUM(J7:J${last})`, true],
    ["TOTAL CESTA BÁSICA", `SUM(O7:O${last})`, true],
  ];
  totais.forEach(([label, formula, moeda], idx) => {
    const r = idx + 1;
    ws.mergeCells(r, 1, r, 2);
    const lc = ws.getCell(r, 1);
    lc.value = label;
    lc.font = { bold: true, size: 10 };
    lc.alignment = { horizontal: "right", vertical: "middle" };
    const vc = ws.getCell(r, 3);
    vc.value = { formula };
    vc.font = { bold: true, size: 10 };
    if (moeda) vc.numFmt = "#,##0.00";
  });

  // --- Título ---
  ws.mergeCells(1, 5, 4, 11);
  const tc = ws.getCell(1, 5);
  tc.value = `CONTROLE DE VALE TRANSPORTE\n${nomeAba}`;
  tc.font = { bold: true, size: 16, color: { argb: AZUL } };
  tc.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

  // --- Cabeçalho (linha 6) ---
  const hr = ws.getRow(6);
  HEADERS.forEach((h, i) => {
    const cell = hr.getCell(i + 1);
    cell.value = h;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 9 };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = bordaFina();
  });
  hr.height = 30;

  // --- Dados (linha 7+) ---
  linhas.forEach((ln, i) => {
    const r = 7 + i;
    const row = ws.getRow(r);
    row.getCell(1).value = ln.cod;
    row.getCell(2).value = ln.obra;
    row.getCell(3).value = ln.matricula ? Number(ln.matricula) : null;
    row.getCell(4).value = ln.nome;
    row.getCell(6).value = ln.valorDiario;
    row.getCell(7).value = ln.dias;
    row.getCell(8).value = { formula: `F${r}*G${r}` }; // Total VT
    row.getCell(10).value = { formula: `F${r}*I${r}` }; // Total M.A
    row.getCell(12).value = { formula: `K${r}*F${r}` }; // Valor Desc VT
    row.getCell(13).value = ln.reembolsoVt; // Reembolso 901 (sistema)
    row.getCell(14).value = ln.vr;
    row.getCell(15).value = ln.cesta;
    row.getCell(17).value = ln.reembolsoVr; // Vr M.A 904 AGOS (sistema)

    for (let c = 1; c <= 25; c++) {
      const cell = row.getCell(c);
      cell.border = bordaFina();
      if (COLS_MOEDA.has(c)) cell.numFmt = "#,##0.00";
      else if (COLS_INT.has(c)) cell.numFmt = "0";
      if (COLS_PREENCHER.has(c))
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AMBAR } };
    }
  });

  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: 25 } };

  const buf = await wb.xlsx.writeBuffer();
  return buf as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// Variante Geosonda
// ---------------------------------------------------------------------------
// Layout próprio da Geosonda (20 colunas, A..T). Os cabeçalhos replicam a
// planilha real para que a reimportação (modo "geosonda" em importacao-vt.ts)
// case as colunas pelo código do evento embutido. Não tem VR nem Cesta.
// Pré-preenchido pelo sistema: Cod, Obra, Matr, Nome, V.Unitário, Qtd e
// Reembolso 901 (lançamento avulso). O restante do apontamento fica em branco
// (destacado em âmbar) para a obra preencher. "Deebito" é ignorado (sempre 0).
const HEADERS_GEO = [
  "Cod", "Obra", "Matr", "Nome", "V. Unitario", "Qtd", "Total VT  276",
  "Sabados", "Total M.A  271", "QTD Desc  VT", "Valor Desc  VT 903",
  "Reembolso  901", "FALTAS\n553", "Deebito", "50%\n150", "100%\n153",
  "HE PAUSA\n140", "AD. NOT\n184", "ATRASO\n558", "H.PREMIO \n50%\n020",
];

const WIDTHS_GEO = [
  11, 25, 11, 40, 14, 9, 16, 10, 16, 11, 16, 16, 11, 10, 10, 10, 12, 11, 11, 13,
];

// 1-based. Monetárias: V.Unit(5), Total VT(7), Total M.A(9), Valor Desc(11),
// Reembolso 901(12). Dias inteiros: Qtd(6), Sabados(8), QTD Desc(10).
const COLS_MOEDA_GEO = new Set([5, 7, 9, 11, 12]);
const COLS_INT_GEO = new Set([6, 8, 10]);
// Colunas que a obra preenche (âmbar). Reembolso 901(12) vem do sistema;
// Deebito(14) é ignorado — nenhum dos dois entra aqui.
const COLS_PREENCHER_GEO = new Set([8, 10, 13, 15, 16, 17, 18, 19, 20]);

export async function construirPlanilhaGeosondaBuffer(
  ano: number,
  mes: number,
  linhas: LinhaPlanilhaVt[]
): Promise<ArrayBuffer> {
  const ExcelJSmod = (await import("exceljs")).default;
  const wb = new ExcelJSmod.Workbook();
  const nomeAba = `PARA ${MES_NOMES[mes - 1]} ${ano}`;
  const ws = wb.addWorksheet(nomeAba, {
    views: [{ state: "frozen", xSplit: 4, ySplit: 6 }],
  });

  WIDTHS_GEO.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const last = 6 + Math.max(linhas.length, 1);

  // --- Totais no topo ---
  const totais: [string, string, boolean][] = [
    ["TOTAL FUNCIONÁRIOS", `COUNTA(D7:D${last})`, false],
    ["TOTAL VALE TRANSPORTE", `SUM(G7:G${last})`, true],
    ["TOTAL REEMBOLSO VT", `SUM(I7:I${last})`, true],
  ];
  totais.forEach(([label, formula, moeda], idx) => {
    const r = idx + 1;
    ws.mergeCells(r, 1, r, 2);
    const lc = ws.getCell(r, 1);
    lc.value = label;
    lc.font = { bold: true, size: 10 };
    lc.alignment = { horizontal: "right", vertical: "middle" };
    const vc = ws.getCell(r, 3);
    vc.value = { formula };
    vc.font = { bold: true, size: 10 };
    if (moeda) vc.numFmt = "#,##0.00";
  });

  // --- Título ---
  ws.mergeCells(1, 5, 4, 11);
  const tc = ws.getCell(1, 5);
  tc.value = `CONTROLE DE VALE TRANSPORTE — GEOSONDA\n${nomeAba}`;
  tc.font = { bold: true, size: 15, color: { argb: AZUL } };
  tc.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

  // --- Cabeçalho (linha 6) ---
  const hr = ws.getRow(6);
  HEADERS_GEO.forEach((h, i) => {
    const cell = hr.getCell(i + 1);
    cell.value = h;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 9 };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = bordaFina();
  });
  hr.height = 34;

  // --- Dados (linha 7+) ---
  linhas.forEach((ln, i) => {
    const r = 7 + i;
    const row = ws.getRow(r);
    row.getCell(1).value = ln.cod;
    row.getCell(2).value = ln.obra;
    row.getCell(3).value = ln.matricula ? Number(ln.matricula) : null;
    row.getCell(4).value = ln.nome;
    row.getCell(5).value = ln.valorDiario;
    row.getCell(6).value = ln.dias;
    row.getCell(7).value = { formula: `E${r}*F${r}` }; // Total VT 276
    row.getCell(9).value = { formula: `E${r}*H${r}` }; // Total M.A 271 (V.Unit x Sabados)
    row.getCell(11).value = { formula: `E${r}*J${r}` }; // Valor Desc VT 903 (V.Unit x QTD Desc)
    row.getCell(12).value = ln.reembolsoVt; // Reembolso 901 (sistema)

    for (let c = 1; c <= 20; c++) {
      const cell = row.getCell(c);
      cell.border = bordaFina();
      if (COLS_MOEDA_GEO.has(c)) cell.numFmt = "#,##0.00";
      else if (COLS_INT_GEO.has(c)) cell.numFmt = "0";
      if (COLS_PREENCHER_GEO.has(c))
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AMBAR } };
    }
  });

  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: 20 } };

  const buf = await wb.xlsx.writeBuffer();
  return buf as ArrayBuffer;
}
