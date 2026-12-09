"use client";

import { jsPDF } from "jspdf";
import { AVISO_LABEL, fmtData, isoData, type RescisaoRow } from "./regras";

export type Empregador = {
  razao_social: string | null;
  cnpj: string | null;
  endereco: string | null;
  cidade: string | null;
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function hojeExtenso(): string {
  const d = new Date();
  return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

/** Gera o aviso prévio (prazo indeterminado) ou o comunicado de dispensa (obra certa)
 *  com os dados do cadastro e baixa o PDF. */
export function baixarAvisoPdf(r: RescisaoRow, emp: Empregador) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const M = 22;
  const W = 210 - M * 2;
  let y = 24;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text((emp.razao_social || "EMPREGADOR").toUpperCase(), M, y);
  y += 5.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const linhaEmp = [emp.cnpj ? `CNPJ ${emp.cnpj}` : null, emp.endereco].filter(Boolean).join(" · ");
  if (linhaEmp) {
    doc.text(linhaEmp, M, y);
    y += 4;
  }
  doc.setDrawColor(200);
  doc.line(M, y + 2, M + W, y + 2);
  y += 16;

  const obraCerta = r.tipo === "obra_certa";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  const titulo = obraCerta
    ? "COMUNICADO DE DISPENSA DO EMPREGADO"
    : "AVISO PRÉVIO DO EMPREGADOR PARA DISPENSA DO EMPREGADO";
  doc.text(titulo, 105, y, { align: "center" });
  y += 14;

  doc.setFontSize(10.5);
  const dados: [string, string][] = obraCerta
    ? [["Funcionário", r.func_nome.toUpperCase()]]
    : [
        ["Funcionário", r.func_nome.toUpperCase()],
        ["Matrícula", r.func_codigo ?? "—"],
        ["Função", (r.func_cargo ?? "—").toUpperCase()],
        ["Admissão", fmtData(r.func_admissao)],
        ["Obra", (r.func_obra ?? "—").toUpperCase()],
        ["Aviso prévio", AVISO_LABEL[r.aviso_previo]],
      ];
  for (const [k, v] of dados) {
    doc.setFont("helvetica", "bold");
    doc.text(`${k}:`, M, y);
    doc.setFont("helvetica", "normal");
    doc.text(v, M + 30, y);
    y += 6.5;
  }
  y += 8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const data = fmtData(r.data_desligamento);
  const paragrafos = obraCerta
    ? [
        "Pelo presente, informamos a V.Sa. a dispensa dos seus serviços e consequentemente rescisão do seu contrato de trabalho a partir desta data de conformidade com o prazo de vigência expresso no item 1 do contrato firmado.",
        "Solicitamos seu comparecimento, de posse da carteira de trabalho e previdência social (CTPS), no departamento pessoal, para dar cumprimento às formalidades legais exigidas, no prazo de 10 dias a contar dessa data.",
        "Para tanto, pedimos a ciência opondo vossa assinatura abaixo.",
      ]
    : [
        `Por não mais convir a esta empresa mantê-lo em nosso quadro de empregados, vimos comunicar-lhe que decidimos rescindir seu contrato de trabalho, a partir de: ${data}.`,
        "Solicitamos seu comparecimento, de posse da Carteira de Trabalho e Previdência Social (CTPS), no departamento pessoal, para dar cumprimento às formalidades legais exigidas, para que vossa senhoria receba suas verbas rescisórias.",
        "Atenciosamente.",
      ];
  for (const p of paragrafos) {
    const linhas = doc.splitTextToSize(p, W);
    doc.text(linhas, M, y, { lineHeightFactor: 1.5 });
    y += linhas.length * 6.2 + 5;
  }

  y += 4;
  if (obraCerta) {
    // No modelo de obra certa a data é a do desligamento ("a partir desta data").
    doc.text(`${emp.cidade ? emp.cidade + ", " : ""}${data}`, M, y);
  } else {
    doc.text(`${emp.cidade ? emp.cidade + ", " : ""}${hojeExtenso()}.`, M + W, y, { align: "right" });
  }
  y += 28;

  const assinatura = (x: number, w: number, rotulo: string, sub?: string) => {
    doc.setDrawColor(120);
    doc.line(x, y, x + w, y);
    doc.setFontSize(9.5);
    doc.text(rotulo, x + w / 2, y + 5, { align: "center" });
    if (sub) {
      doc.setFontSize(8.5);
      doc.setTextColor(110);
      doc.text(sub, x + w / 2, y + 9.5, { align: "center" });
      doc.setTextColor(0);
    }
  };
  assinatura(M, 75, "Empregador");
  assinatura(M + W - 75, 75, "Ciente do empregado", "data ___/___/______");
  y += 30;
  assinatura(M, 75, "Testemunha 1 (se houver recusa)");
  assinatura(M + W - 75, 75, "Testemunha 2 (se houver recusa)");

  const nome = `${obraCerta ? "Comunicado" : "Aviso"}_${r.func_nome.replace(/\s+/g, "_")}_${isoData(new Date())}.pdf`;
  doc.save(nome);
}
