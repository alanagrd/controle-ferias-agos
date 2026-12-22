import {
  DOCS_QUADRADOS,
  DOC_REGRAS,
  DOC_LABEL,
  nomeDocInicial,
  statusDoc,
  type Etapa,
  type StatusDoc,
} from "@/lib/rescisoes/regras";

const ESTILO: Record<StatusDoc, string> = {
  ok: "bg-[#EEF3E2] text-[#4F6B1F] border-transparent dark:bg-[#2a3519] dark:text-[#b5cf7a]",
  pendente: "bg-[#FBEFD9] text-[#8A4B0F] border-transparent dark:bg-[#3d2c12] dark:text-[#f0b464]",
  futuro: "bg-slate-100 text-slate-400 border-transparent dark:bg-slate-800 dark:text-slate-500",
  na: "bg-transparent text-slate-300 border-dashed border-slate-300 line-through dark:text-slate-600 dark:border-slate-700",
};

const TXT: Record<StatusDoc, string> = {
  ok: "concluído",
  pendente: "pendente",
  futuro: "ainda não",
  na: "não se aplica",
};

/** Quadradinhos AV · ASO · TR · EF · PG · AS · SD. */
export function DocQuadrados({
  tipo,
  etapa,
  tem,
  semAso = false,
  zerada = false,
}: {
  tipo: string;
  etapa: Etapa;
  tem: Set<string>;
  semAso?: boolean;
  zerada?: boolean;
}) {
  return (
    <div className="flex gap-1">
      {DOCS_QUADRADOS.map((d) => {
        const st = statusDoc(d, tipo, etapa, tem.has(d), semAso, zerada);
        const nome = d === "aviso" ? nomeDocInicial(tipo) : DOC_LABEL[d];
        return (
          <span
            key={d}
            title={`${nome}: ${d === "aso" && semAso && st === "na" ? "dispensado (menos de 3 meses de casa)" : d === "comprovante_pagamento" && st === "na" ? "rescisão zerada, sem valor a pagar" : TXT[st]}`}
            className={`inline-flex items-center justify-center h-6 min-w-[30px] px-1 rounded-md border text-[10.5px] font-semibold tracking-tight ${ESTILO[st]}`}
          >
            {DOC_REGRAS[d].sigla}
          </span>
        );
      })}
    </div>
  );
}

export function LegendaDocs() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-500 dark:text-slate-400">
      <span>AV Aviso · TR TRCT · PG Pagamento · AS Assinatura · ASO · EF Extrato FGTS · SD Seguro-desemprego</span>
      {(["ok", "pendente", "futuro", "na"] as StatusDoc[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`inline-block w-3 h-3 rounded border ${ESTILO[s]}`} />
          {s === "na" ? "não se aplica (seguro só em sem justa causa)" : TXT[s]}
        </span>
      ))}
    </div>
  );
}

export const pill = {
  obra: "bg-[#FBEFD9] text-[#8A4B0F] dark:bg-[#3d2c12] dark:text-[#f0b464]",
  rh: "bg-[#E7EFFA] text-[#1E4E8C] dark:bg-[#16283f] dark:text-[#8cb4ea]",
  ok: "bg-[#EEF3E2] text-[#4F6B1F] dark:bg-[#2a3519] dark:text-[#b5cf7a]",
  risco: "bg-[#FBE9E9] text-[#9B2C2C] dark:bg-[#3d1717] dark:text-[#f09a9a]",
  neutro: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export const btnPrimario =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-agos-charcoal hover:bg-black text-white dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white px-4 py-2 text-sm font-medium transition disabled:opacity-50";
export const btnSecundario =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-4 py-2 text-sm font-medium transition disabled:opacity-50";
export const card =
  "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl";
export const label = "block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5";
