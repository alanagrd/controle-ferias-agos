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

type Modelo = "indenizado" | "trabalhado" | "obra_certa" | "justa_causa";

function modeloDe(r: RescisaoRow): Modelo {
  if (r.tipo === "obra_certa") return "obra_certa";
  if (r.tipo === "justa_causa") return "justa_causa";
  return r.aviso_previo === "trabalhado" ? "trabalhado" : "indenizado";
}

const TITULOS: Record<Modelo, string> = {
  indenizado: "AVISO PRÉVIO DO EMPREGADOR PARA DISPENSA DO EMPREGADO",
  trabalhado: "AVISO PRÉVIO TRABALHADO AO EMPREGADO",
  obra_certa: "COMUNICADO DE DISPENSA DO EMPREGADO",
  justa_causa: "COMUNICADO DE DISPENSA POR JUSTA CAUSA",
};

/** Nome curto do documento gerado, para o botão de baixar. */
export function nomeDocGerado(r: RescisaoRow): string {
  const m = modeloDe(r);
  return m === "obra_certa" || m === "justa_causa" ? "comunicado" : "aviso";
}

/** Gera o documento inicial da dispensa com os dados do cadastro e baixa o PDF:
 *  aviso prévio indenizado ou trabalhado (prazo indeterminado), comunicado de
 *  dispensa (obra certa) ou comunicado de justa causa. */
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

  const modelo = modeloDe(r);
  const obraCerta = modelo === "obra_certa";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(TITULOS[modelo], 105, y, { align: "center" });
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
        ...(modelo === "justa_causa" ? [] : [["Aviso prévio", AVISO_LABEL[r.aviso_previo]] as [string, string]]),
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
  const CAIXA = "( )  "; // marcação para o funcionário escolher à mão
  const paragrafos: { t: string; negrito?: boolean; recuo?: number; junto?: boolean }[] = {
    obra_certa: [
      { t: "Pelo presente, informamos a V.Sa. a dispensa dos seus serviços e consequentemente rescisão do seu contrato de trabalho a partir desta data de conformidade com o prazo de vigência expresso no item 1 do contrato firmado." },
      { t: "Solicitamos seu comparecimento, de posse da carteira de trabalho e previdência social (CTPS), no departamento pessoal, para dar cumprimento às formalidades legais exigidas, no prazo de 10 dias a contar dessa data." },
      { t: "Para tanto, pedimos a ciência opondo vossa assinatura abaixo." },
    ],
    indenizado: [
      { t: `Por não mais convir a esta empresa mantê-lo em nosso quadro de empregados, vimos comunicar-lhe que decidimos rescindir seu contrato de trabalho, a partir de: ${data}.` },
      { t: "Solicitamos seu comparecimento, de posse da Carteira de Trabalho e Previdência Social (CTPS), no departamento pessoal, para dar cumprimento às formalidades legais exigidas, para que vossa senhoria receba suas verbas rescisórias." },
      { t: "Atenciosamente." },
    ],
    trabalhado: [
      { t: "Por não mais convir a esta empresa mantê-lo em nosso quadro de empregados, vimos avisá-lo nesta data, nos termos e para os efeitos do disposto no artigo 487, item II, Cap. VI, Título IV do Decreto-Lei nº 5.452 de 01/05/1943 (CLT)." },
      { t: "O aviso prévio de 30 dias será trabalhado e contado a partir do primeiro dia subsequente à entrega deste." },
      { t: "Opção quando aviso trabalhado (art. 488 da CLT):", negrito: true, junto: true },
      { t: `${CAIXA}Declaro-me ciente, optando pela redução de 2 (duas) horas diárias.`, recuo: 4, junto: true },
      { t: `${CAIXA}Declaro-me ciente, optando pela ausência no trabalho de 7 (sete) dias corridos.`, recuo: 4 },
      { t: "Pedimos a devolução da presente com seu \"Ciente\"." },
    ],
    justa_causa: [
      { t: `Comunicamos que, a partir de ${data}, fica rescindido o seu contrato de trabalho por justa causa, com fundamento no artigo 482 da Consolidação das Leis do Trabalho (CLT), pelo motivo descrito abaixo:` },
      { t: (r.motivo ?? "").trim() || "________________________________________________________________________________", negrito: true, recuo: 4 },
      { t: "A decisão considera os fatos acima e o histórico funcional do empregado, incluindo as advertências e suspensões aplicadas anteriormente." },
      { t: "Solicitamos seu comparecimento, de posse da Carteira de Trabalho e Previdência Social (CTPS), no departamento pessoal, para dar cumprimento às formalidades legais exigidas e receber as verbas rescisórias devidas." },
      { t: "Caso o empregado se recuse a assinar, este comunicado será lido na presença de duas testemunhas, que assinarão abaixo." },
    ],
  }[modelo];
  for (const p of paragrafos) {
    const x = M + (p.recuo ?? 0);
    doc.setFont("helvetica", p.negrito ? "bold" : "normal");
    const linhas = doc.splitTextToSize(p.t, W - (p.recuo ?? 0));
    doc.text(linhas, x, y, { lineHeightFactor: 1.5 });
    y += linhas.length * 6.2 + (p.junto ? 1.5 : 5);
  }
  doc.setFont("helvetica", "normal");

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

  const prefixo = nomeDocGerado(r) === "comunicado" ? "Comunicado" : "Aviso";
  const nome = `${prefixo}_${r.func_nome.replace(/\s+/g, "_")}_${isoData(new Date())}.pdf`;
  doc.save(nome);
}
