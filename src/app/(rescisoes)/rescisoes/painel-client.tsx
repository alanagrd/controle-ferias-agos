"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ETAPAS,
  asoDispensado,
  TIPOS,
  alertaPrazo,
  estaPago,
  aguardaAssinaturaZerada,
  fmtData,
  fmtPagamento,
  pagamentoPrevisto,
  quemAgora,
  tipoInfo,
  type RescisaoRow,
} from "@/lib/rescisoes/regras";
import { DocQuadrados, LegendaDocs, btnPrimario, card, pill } from "./ui";

export type LinhaPainel = Pick<
  RescisaoRow,
  | "id"
  | "func_nome"
  | "func_codigo"
  | "func_obra"
  | "func_cargo"
  | "func_admissao"
  | "tipo"
  | "etapa"
  | "data_desligamento"
  | "prazo_pagamento"
  | "prazo_conferencia"
  | "solicitante_nome"
  | "origem"
  | "data_telegrama"
  | "criado_em"
  | "concluida_em"
  | "atualizado_em"
  | "zerada"
> & { docs: string[] };

type Filtro = "obra" | "rh" | "tr" | "ass" | "alt" | "pg" | "risco" | null;

function pago(r: LinhaPainel) {
  return estaPago(r.etapa, r.docs.includes("comprovante_pagamento"), r.zerada);
}

function alerta(r: LinhaPainel) {
  return alertaPrazo(r, r.docs.includes("comprovante_pagamento"));
}

/** Data usada para ordenar a coluna Prazo: pagamento previsto (ou a data
 *  de conclusão, nas encerradas). */
function dataPrazo(r: LinhaPainel): string | null {
  if (r.etapa === "concluida") return r.concluida_em?.slice(0, 10) ?? null;
  if (r.etapa === "cancelada") return null;
  if (r.etapa === "aguardando_abandono") return r.data_desligamento; // previsão: telegrama + 30
  if (r.zerada && !aguardaAssinaturaZerada(r.etapa, true)) return null;
  if (pago(r)) return null; // já paga: vai para o fim da fila
  return r.prazo_pagamento ? pagamentoPrevisto(r.prazo_pagamento) : null;
}

function emRisco(r: LinhaPainel) {
  return alerta(r).nivel === "risco";
}

const CARTOES: { id: Exclude<Filtro, null>; label: string; sub: string; cor: string; teste: (r: LinhaPainel) => boolean }[] = [
  { id: "obra", label: "Aguardando obra", sub: "avisos, conferência e assinaturas", cor: "#E8A33D", teste: (r) => quemAgora(r) === "obra" },
  { id: "rh", label: "Aguardando RH", sub: "análise e processamento", cor: "#4C7BC0", teste: (r) => quemAgora(r) === "rh" },
  { id: "tr", label: "Sem TRCT", sub: "rescisão ainda não calculada", cor: "#4C7BC0", teste: (r) => !r.docs.includes("trct") },
  { id: "ass", label: "Assinaturas pendentes", sub: "aviso ou documentos finais", cor: "#E8A33D", teste: (r) => r.etapa === "documentos_obra" || r.etapa === "assinatura_final" },
  { id: "alt", label: "Alteração pedida", sub: "obra pediu ajuste", cor: "#4C7BC0", teste: (r) => r.etapa === "ajuste_rh" },
  { id: "pg", label: "Sem comprovante", sub: "pagamento não anexado", cor: "#E8A33D", teste: (r) => r.etapa === "pagamento" && !pago(r) },
  { id: "risco", label: "Prazo em risco", sub: "pagamento ou conferência", cor: "#C2413B", teste: emRisco },
];

export default function PainelClient({ linhas, concluidasSemana }: { linhas: LinhaPainel[]; concluidasSemana: number }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<Filtro>(null);
  const [situacao, setSituacao] = useState<"andamento" | "concluidas">("andamento");
  const [obra, setObra] = useState("");
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  // Ordem pela coluna Prazo: null = padrão (em risco primeiro).
  const [ordem, setOrdem] = useState<"asc" | "desc" | null>(null);

  const andamento = useMemo(() => linhas.filter((r) => !["concluida", "cancelada"].includes(r.etapa)), [linhas]);
  const obras = useMemo(() => [...new Set(linhas.map((r) => r.func_obra).filter(Boolean) as string[])].sort(), [linhas]);


  const visiveis = useMemo(() => {
    const base = situacao === "andamento" ? andamento : linhas.filter((r) => ["concluida", "cancelada"].includes(r.etapa));
    const q = busca.trim().toLowerCase();
    const cartao = CARTOES.find((c) => c.id === filtro);
    return base
      .filter((r) => !obra || r.func_obra === obra)
      .filter((r) => !tipo || r.tipo === tipo)
      .filter((r) => !q || r.func_nome.toLowerCase().includes(q) || (r.func_codigo ?? "").includes(q))
      .filter((r) => situacao !== "andamento" || !cartao || cartao.teste(r))
      .sort((a, b) => {
        if (!ordem) return Number(emRisco(b)) - Number(emRisco(a));
        const ka = dataPrazo(a);
        const kb = dataPrazo(b);
        if (!ka || !kb) return ka ? -1 : kb ? 1 : 0; // sem data sempre no fim
        return ordem === "asc" ? ka.localeCompare(kb) : kb.localeCompare(ka);
      });
  }, [andamento, linhas, situacao, obra, tipo, busca, filtro, ordem]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Rescisões</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {andamento.length} em andamento · {concluidasSemana} concluída{concluidasSemana === 1 ? "" : "s"} esta semana
          </p>
        </div>
        <Link href="/rescisoes/nova" className={btnPrimario}>
          Nova rescisão
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-7 gap-3">
        {CARTOES.map((c) => {
          const n = andamento.filter(c.teste).length;
          const on = filtro === c.id;
          return (
            <button
              key={c.id}
              onClick={() => {
                setSituacao("andamento");
                setFiltro(on ? null : c.id);
              }}
              className={`${card} text-left p-4 flex flex-col gap-1.5 transition ${on ? "ring-2 ring-slate-900 dark:ring-slate-100 border-transparent" : "hover:border-slate-300 dark:hover:border-slate-700"}`}
            >
              <span className="flex items-center gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                <span className="w-2 h-2 rounded-full" style={{ background: c.cor }} />
                {c.label}
              </span>
              <span className={`text-2xl font-semibold tracking-tight ${c.id === "risco" && n > 0 ? "text-[#9B2C2C] dark:text-[#f09a9a]" : "text-slate-900 dark:text-slate-100"}`}>{n}</span>
              <span className="text-[12px] text-slate-400">{c.sub}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-[220px]" placeholder="Buscar funcionário…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="input max-w-[220px]" value={obra} onChange={(e) => setObra(e.target.value)}>
          <option value="">Todas as obras</option>
          {obras.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <select className="input max-w-[200px]" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {TIPOS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 p-0.5 bg-white dark:bg-slate-900">
          {(["andamento", "concluidas"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSituacao(s)}
              className={`px-3 py-1.5 text-[13px] rounded-md ${situacao === s ? "bg-slate-100 dark:bg-slate-800 font-medium text-slate-900 dark:text-slate-100" : "text-slate-500"}`}
            >
              {s === "andamento" ? "Em andamento" : "Encerradas"}
            </button>
          ))}
        </div>
        {filtro && situacao === "andamento" && (
          <button onClick={() => setFiltro(null)} className={`text-[12px] px-2.5 py-1 rounded-full ${pill.neutro}`}>
            Filtro: {CARTOES.find((c) => c.id === filtro)?.label} ✕
          </button>
        )}
      </div>

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <th className="px-4 py-3 font-medium">Funcionário</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Dispensa</th>
              <th className="px-4 py-3 font-medium">Etapa</th>
              <th className="px-4 py-3 font-medium">Com quem</th>
              <th className="px-4 py-3 font-medium">Documentos</th>
              <th className="px-4 py-3 font-medium">
                <button
                  onClick={() => setOrdem(ordem === null ? "asc" : ordem === "asc" ? "desc" : null)}
                  className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 ${ordem ? "text-slate-900 dark:text-slate-100" : ""}`}
                  title={ordem === null ? "Ordenar por data (mais próxima primeiro)" : ordem === "asc" ? "Ordenar por data (mais distante primeiro)" : "Voltar à ordem padrão"}
                >
                  Prazo
                  <span className="text-[10px]">{ordem === "asc" ? "▲" : ordem === "desc" ? "▼" : "↕"}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {visiveis.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                  {linhas.length === 0 ? "Nenhuma rescisão ainda. Clique em Nova rescisão para abrir a primeira." : "Nada encontrado com esses filtros."}
                </td>
              </tr>
            )}
            {visiveis.map((r) => {
              const quem = quemAgora(r);
              const a = alerta(r);
              const jaPago = pago(r);
              return (
                <tr
                  key={r.id}
                  onClick={() => router.push(`/rescisoes/${r.id}`)}
                  className="border-b last:border-0 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <Link href={`/rescisoes/${r.id}`} className="font-medium text-slate-900 dark:text-slate-100">
                      {r.func_nome}
                    </Link>
                    <div className="text-[12px] text-slate-400">
                      {r.func_codigo ?? "—"} · {r.func_obra ?? "—"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{tipoInfo(r.tipo).label}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                    {r.etapa === "aguardando_abandono" ? (
                      <span title="Prevista: 30 dias do telegrama">prev. {fmtData(r.data_desligamento)}</span>
                    ) : (
                      fmtData(r.data_desligamento)
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                    {ETAPAS[r.etapa].label}
                    {jaPago && (
                      <span className={`ml-2 inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${pill.ok}`}>PAGO</span>
                    )}
                    {r.zerada && r.etapa !== "cancelada" && (
                      <span title="Sem valor a pagar" className={`ml-2 inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${pill.neutro}`}>ZERADA</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {quem ? (
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill[quem]}`}>
                        {quem === "rh" ? "RH" : "Obra"}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <DocQuadrados tipo={r.tipo} etapa={r.etapa} tem={new Set(r.docs)} semAso={asoDispensado(r.func_admissao, r.data_desligamento)} zerada={r.zerada} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={
                        a.nivel === "risco"
                          ? "text-[#9B2C2C] dark:text-[#f09a9a] font-medium"
                          : a.nivel === "atencao"
                            ? "text-[#8A4B0F] dark:text-[#f0b464]"
                            : "text-slate-500"
                      }
                    >
                      {r.etapa === "concluida" ? `Concluída ${fmtData(r.concluida_em)}` : a.texto}
                    </span>
                    {r.prazo_pagamento && !jaPago && (!r.zerada || aguardaAssinaturaZerada(r.etapa, true)) && !["concluida", "cancelada"].includes(r.etapa) && (
                      <div
                        className="text-[12px] text-slate-400 tabular-nums"
                        title={fmtPagamento(r.prazo_pagamento)}
                      >
                        {r.zerada ? "Assinar" : "Pagar"} até {fmtPagamento(r.prazo_pagamento, false)}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <LegendaDocs />
    </div>
  );
}
