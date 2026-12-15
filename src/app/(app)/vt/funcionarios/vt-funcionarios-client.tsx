"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type {
  Competencia,
  Funcionario,
  FuncionarioCompetencia,
  LancamentoVt,
} from "@/lib/types";
import {
  COMPETENCIA_STATUS_BADGE_CLASS,
  COMPETENCIA_STATUS_LABEL,
  fmtMoeda,
  nomeCompetencia,
} from "@/lib/status-vt";
import { fmtDate } from "@/lib/status";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

/** Extrai uma mensagem legível de um erro Supabase (tipado como unknown). */
function msgErro(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return String(e);
}

type FuncionarioLite = Pick<
  Funcionario,
  | "id"
  | "codigo"
  | "nome"
  | "obra"
  | "status"
  | "cliente_razao_social"
  | "cliente_codigo"
>;

/** Cliente resolvido para uma obra (código + razão social). */
type ObraCliente = { codigo: string; razao: string };

type LancamentoLite = Pick<
  LancamentoVt,
  "id" | "func_comp_id" | "data" | "valor" | "motivo" | "cobrado_cliente"
>;

type Row = {
  fc: FuncionarioCompetencia;
  f: FuncionarioLite | undefined;
  vtAvulso: number;
  vrAvulso: number;
};

type SortKey = "nome" | "obra" | "cliente" | "total";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const MOTIVO_OPCOES = [
  "Reembolso VT",
  "Desconto VT",
  "Reembolso VR",
  "Desconto VR",
] as const;

export default function VtFuncionariosClient({
  competencias,
  competenciaAtual,
  funcionarios,
  funcComp,
  lancamentos,
}: {
  competencias: Competencia[];
  competenciaAtual: Competencia | null;
  funcionarios: FuncionarioLite[];
  funcComp: FuncionarioCompetencia[];
  lancamentos: LancamentoLite[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [funcCompState, setFuncCompState] = useState(funcComp);
  const [funcionariosState, setFuncionariosState] = useState(funcionarios);
  const [lancamentosState, setLancamentosState] = useState(lancamentos);

  const [busca, setBusca] = useState("");
  const [obraFilter, setObraFilter] = useState("");
  const [clienteFilter, setClienteFilter] = useState("");
  const [mostrarDispensados, setMostrarDispensados] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("nome");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [exportando, setExportando] = useState(false);

  const [showAbrirCompetencia, setShowAbrirCompetencia] = useState(false);
  const [showNovoFuncionario, setShowNovoFuncionario] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);
  const [lancamentosRow, setLancamentosRow] = useState<Row | null>(null);

  const funcionariosPorId = useMemo(() => {
    const map = new Map<string, FuncionarioLite>();
    funcionariosState.forEach((f) => map.set(f.id, f));
    return map;
  }, [funcionariosState]);

  // Cliente de cada obra = cliente dominante entre os ativos que já estão nela
  // (código + razão vêm emparelhados do arquivo de ativos). Usado para alinhar
  // o cadastro do funcionário quando ele é transferido de obra no meio do mês.
  const obraClienteMap = useMemo(() => {
    const cont = new Map<string, Map<string, ObraCliente & { n: number }>>();
    funcionariosState.forEach((f) => {
      if (f.status !== "ATIVO") return;
      const obra = (f.obra ?? "").trim();
      const codigo = (f.cliente_codigo ?? "").trim();
      if (!obra || !codigo) return;
      const razao = (f.cliente_razao_social ?? "").trim();
      const chave = `${codigo}|${razao}`;
      const m = cont.get(obra) ?? new Map<string, ObraCliente & { n: number }>();
      const cur = m.get(chave) ?? { codigo, razao, n: 0 };
      cur.n += 1;
      m.set(chave, cur);
      cont.set(obra, m);
    });
    const map = new Map<string, ObraCliente>();
    cont.forEach((m, obra) => {
      const best = Array.from(m.values()).reduce<
        (ObraCliente & { n: number }) | null
      >((acc, v) => (!acc || v.n > acc.n ? v : acc), null);
      if (best) map.set(obra, { codigo: best.codigo, razao: best.razao });
    });
    return map;
  }, [funcionariosState]);

  const lancamentosPorFuncComp = useMemo(() => {
    const map = new Map<string, LancamentoLite[]>();
    lancamentosState.forEach((l) => {
      const arr = map.get(l.func_comp_id) ?? [];
      arr.push(l);
      map.set(l.func_comp_id, arr);
    });
    return map;
  }, [lancamentosState]);

  const rows = useMemo<Row[]>(
    () =>
      funcCompState.map((fc) => {
        const ls = lancamentosPorFuncComp.get(fc.id) ?? [];
        const vtAvulso = ls
          .filter((l) => l.motivo?.includes("VT"))
          .reduce((acc, l) => acc + l.valor, 0);
        const vrAvulso = ls
          .filter((l) => l.motivo?.includes("VR"))
          .reduce((acc, l) => acc + l.valor, 0);
        return {
          fc,
          f: funcionariosPorId.get(fc.funcionario_id),
          vtAvulso,
          vrAvulso,
        };
      }),
    [funcCompState, funcionariosPorId, lancamentosPorFuncComp]
  );

  const obras = useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.fc.obra_snapshot).filter((o): o is string => !!o))
      ).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [rows]
  );

  const clientes = useMemo(
    () =>
      Array.from(
        new Set(
          rows.map((r) => r.f?.cliente_razao_social).filter((c): c is string => !!c)
        )
      ).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [rows]
  );

  const filtered = useMemo(() => {
    const f = rows.filter((r) => {
      if (!mostrarDispensados && r.fc.status_no_mes === "DISPENSADO") return false;
      if (obraFilter && r.fc.obra_snapshot !== obraFilter) return false;
      if (clienteFilter && r.f?.cliente_razao_social !== clienteFilter) return false;
      if (busca.trim()) {
        const q = busca.trim().toUpperCase();
        const nome = r.f?.nome?.toUpperCase() ?? "";
        const codigo = r.f?.codigo ?? "";
        if (!nome.includes(q) && !codigo.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir;
    return f.sort((a, b) => {
      switch (sortKey) {
        case "obra":
          return dir * (a.fc.obra_snapshot ?? "").localeCompare(b.fc.obra_snapshot ?? "", "pt-BR");
        case "cliente":
          return (
            dir *
            (a.f?.cliente_razao_social ?? "").localeCompare(
              b.f?.cliente_razao_social ?? "",
              "pt-BR"
            )
          );
        case "total":
          return dir * ((a.fc.valor_total ?? 0) - (b.fc.valor_total ?? 0));
        case "nome":
        default:
          return dir * (a.f?.nome ?? "").localeCompare(b.f?.nome ?? "", "pt-BR");
      }
    });
  }, [rows, mostrarDispensados, obraFilter, clienteFilter, busca, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 1 ? -1 : 1));
    } else {
      setSortKey(key);
      setSortDir(1);
    }
  }

  // Dispensa manual SÓ nesta competência (snapshot). Não inativa o cadastro —
  // a dispensa geral (INATIVO em todos os módulos) continua vindo da importação
  // de ativos, que detecta por ausência na planilha.
  async function toggleDispensaMes(r: Row) {
    if (!competenciaAtual || competenciaAtual.status !== "ABERTA") return;
    const dispensar = r.fc.status_no_mes === "ATIVO";
    if (dispensar) {
      const ok = window.confirm(
        `Dispensar ${r.f?.nome ?? "este funcionário"} apenas na competência ` +
          `${nomeCompetencia(competenciaAtual.ano, competenciaAtual.mes)}?\n\n` +
          `Isso NÃO inativa o cadastro — a dispensa geral continua vindo da ` +
          `importação de ativos.`
      );
      if (!ok) return;
    }
    const { data, error } = await supabase
      .from("vt_funcionario_competencia")
      .update({ status_no_mes: dispensar ? "DISPENSADO" : "ATIVO" })
      .eq("id", r.fc.id)
      .select(
        "id, funcionario_id, competencia_id, obra_snapshot, status_no_mes, tipo_vt, valor_diario, dias_uteis, valor_total, vr_valor"
      )
      .single();
    if (error || !data) {
      alert(error?.message ?? "Erro ao atualizar a dispensa.");
      return;
    }
    setFuncCompState((prev) =>
      prev.map((fc) => (fc.id === data.id ? (data as FuncionarioCompetencia) : fc))
    );
  }

  const totalFiltrado = filtered.reduce((acc, r) => acc + (r.fc.valor_total ?? 0), 0);
  const totalVr = filtered.reduce((acc, r) => acc + (r.fc.vr_valor ?? 0), 0);

  async function handleExportar() {
    if (!competenciaAtual || exportando) return;
    const obra = obraFilter.trim();
    const sufixo = obra ? ` ${obra}` : "";
    setExportando(true);
    try {
      // Usa a mesma exportação rica da tela de Importação (formato VT RIO,
      // com fórmulas e todas as colunas). Respeita o filtro de obra da tela.
      const res = await fetch("/api/vt/planilha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competenciaId: competenciaAtual.id,
          obra: obra || undefined,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "Erro ao gerar a planilha.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `VT ${nomeCompetencia(
        competenciaAtual.ano,
        competenciaAtual.mes
      )}${sufixo}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Erro ao gerar a planilha.");
    } finally {
      setExportando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Funcionários & VT
          </h1>
          {competenciaAtual && (
            <div className="flex items-center gap-2 mt-1">
              <select
                value={competenciaAtual.id}
                onChange={(e) =>
                  router.push(`/vt/funcionarios?competencia=${e.target.value}`)
                }
                className="input w-auto text-xs py-1"
              >
                {competencias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {nomeCompetencia(c.ano, c.mes)}
                  </option>
                ))}
              </select>
              <span
                className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${
                  COMPETENCIA_STATUS_BADGE_CLASS[competenciaAtual.status]
                }`}
              >
                {COMPETENCIA_STATUS_LABEL[competenciaAtual.status]}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {competenciaAtual && (
            <>
              <button
                onClick={handleExportar}
                disabled={exportando}
                className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {exportando ? "Exportando…" : "Exportar planilha"}
              </button>
              <button
                onClick={() => setShowNovoFuncionario(true)}
                className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                + Novo funcionário
              </button>
            </>
          )}
          <button
            onClick={() => setShowAbrirCompetencia(true)}
            className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2"
          >
            + Abrir competência
          </button>
        </div>
      </div>

      {!competenciaAtual ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Nenhuma competência aberta ainda. Clique em &quot;Abrir competência&quot;
            para fazer o snapshot dos funcionários ativos.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[13px] text-slate-500 dark:text-slate-400 font-medium">
                Buscar
              </label>
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome ou matrícula..."
                className="input min-w-[220px]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] text-slate-500 dark:text-slate-400 font-medium">
                Cliente
              </label>
              <select
                value={clienteFilter}
                onChange={(e) => setClienteFilter(e.target.value)}
                className="input min-w-[200px]"
              >
                <option value="">Todos</option>
                {clientes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] text-slate-500 dark:text-slate-400 font-medium">
                Centro de custo (obra)
              </label>
              <select
                value={obraFilter}
                onChange={(e) => setObraFilter(e.target.value)}
                className="input min-w-[180px]"
              >
                <option value="">Todas</option>
                {obras.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 pb-2">
              <input
                type="checkbox"
                checked={mostrarDispensados}
                onChange={(e) => setMostrarDispensados(e.target.checked)}
              />
              Mostrar dispensados
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 font-medium">
                Funcionários
              </p>
              <p className="text-[26px] font-bold mt-1 leading-none text-slate-900 dark:text-slate-100">
                {filtered.length}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 truncate">
                {obraFilter
                  ? `Obra ${obraFilter}`
                  : clienteFilter
                  ? clienteFilter
                  : "Todas as obras"}{" "}
                · de {rows.length} no total
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 font-medium">
                Total VT
              </p>
              <p className="text-[26px] font-bold mt-1 leading-none text-slate-900 dark:text-slate-100">
                {fmtMoeda(totalFiltrado)}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                soma do total VT filtrado
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 font-medium">
                Total VR
              </p>
              <p className="text-[26px] font-bold mt-1 leading-none text-slate-900 dark:text-slate-100">
                {fmtMoeda(totalVr)}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                soma do VR filtrado
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto max-h-[70vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 z-[1]">
                  <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <SortableTh label="Obra" active={sortKey === "obra"} dir={sortDir} onClick={() => toggleSort("obra")} />
                    <SortableTh label="Cliente" active={sortKey === "cliente"} dir={sortDir} onClick={() => toggleSort("cliente")} />
                    <SortableTh label="Funcionário" active={sortKey === "nome"} dir={sortDir} onClick={() => toggleSort("nome")} />
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Matrícula</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">Valor/dia</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">Dias</th>
                    <SortableTh label="Total VT" align="right" active={sortKey === "total"} dir={sortDir} onClick={() => toggleSort("total")} />
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">VR</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">Avulso VT</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">Avulso VR</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap sticky right-0 bg-slate-50 dark:bg-slate-800 z-[2] border-l border-slate-100 dark:border-slate-700"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr
                      key={r.fc.id}
                      className="group border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <td className="py-2 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {r.fc.obra_snapshot ?? "—"}
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500 dark:text-slate-400 max-w-[160px] truncate">
                        {r.f?.cliente_razao_social ?? "—"}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {r.f?.nome ?? "(funcionário não encontrado)"}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-400">
                        {r.f?.codigo ?? "—"}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {r.fc.valor_diario != null ? fmtMoeda(r.fc.valor_diario) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {r.fc.dias_uteis ?? "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {fmtMoeda(r.fc.valor_total)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {r.fc.vr_valor != null ? fmtMoeda(r.fc.vr_valor) : "—"}
                      </td>
                      <td
                        className={`py-2 px-3 text-right ${
                          r.vtAvulso < 0
                            ? "text-red-600 dark:text-red-400"
                            : r.vtAvulso > 0
                            ? "text-agos-green-dark dark:text-agos-green-light"
                            : "text-slate-400"
                        }`}
                      >
                        {r.vtAvulso !== 0 ? fmtMoeda(r.vtAvulso) : "—"}
                      </td>
                      <td
                        className={`py-2 px-3 text-right ${
                          r.vrAvulso < 0
                            ? "text-red-600 dark:text-red-400"
                            : r.vrAvulso > 0
                            ? "text-agos-green-dark dark:text-agos-green-light"
                            : "text-slate-400"
                        }`}
                      >
                        {r.vrAvulso !== 0 ? fmtMoeda(r.vrAvulso) : "—"}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={
                            r.fc.status_no_mes === "ATIVO"
                              ? "text-[11px] font-semibold rounded-full px-2 py-0.5 bg-agos-green/10 text-agos-green-dark"
                              : "text-[11px] font-semibold rounded-full px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-500"
                          }
                        >
                          {r.fc.status_no_mes === "ATIVO" ? "Ativo" : "Dispensado"}
                        </span>
                      </td>
                      <td className="py-2 px-3 sticky right-0 whitespace-nowrap bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/60 border-l border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => setEditRow(r)}
                            className="text-xs font-semibold text-agos-green-dark dark:text-agos-green-light hover:underline"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => setLancamentosRow(r)}
                            className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:underline"
                          >
                            Avulso{r.vtAvulso !== 0 || r.vrAvulso !== 0 ? "" : " +"}
                          </button>
                          {competenciaAtual?.status === "ABERTA" && (
                            <button
                              onClick={() => toggleDispensaMes(r)}
                              className={
                                r.fc.status_no_mes === "ATIVO"
                                  ? "text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                                  : "text-xs font-semibold text-agos-green-dark dark:text-agos-green-light hover:underline"
                              }
                            >
                              {r.fc.status_no_mes === "ATIVO"
                                ? "Dispensar"
                                : "Reativar"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={12} className="py-4 px-3 text-slate-500 dark:text-slate-400">
                        Nenhum funcionário encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {showAbrirCompetencia && (
        <AbrirCompetenciaModal
          onClose={() => setShowAbrirCompetencia(false)}
          supabase={supabase}
          router={router}
        />
      )}

      {showNovoFuncionario && competenciaAtual && (
        <NovoFuncionarioModal
          competenciaId={competenciaAtual.id}
          funcionarios={funcionarios}
          jaNaCompetencia={new Set(funcCompState.map((fc) => fc.funcionario_id))}
          supabase={supabase}
          onClose={() => setShowNovoFuncionario(false)}
          onCreated={(novoFc, lancamento) => {
            setFuncCompState((prev) => [...prev, novoFc]);
            if (lancamento) setLancamentosState((prev) => [...prev, lancamento]);
            setShowNovoFuncionario(false);
          }}
        />
      )}

      {editRow && (
        <EditFuncCompModal
          row={editRow}
          supabase={supabase}
          obraClienteMap={obraClienteMap}
          onClose={() => setEditRow(null)}
          onSaved={(updated, clienteUpdate) => {
            setFuncCompState((prev) =>
              prev.map((fc) => (fc.id === updated.id ? updated : fc))
            );
            if (clienteUpdate) {
              setFuncionariosState((prev) =>
                prev.map((f) =>
                  f.id === clienteUpdate.funcionarioId
                    ? {
                        ...f,
                        obra: clienteUpdate.obra,
                        cliente_codigo: clienteUpdate.cliente_codigo,
                        cliente_razao_social: clienteUpdate.cliente_razao_social,
                      }
                    : f
                )
              );
            }
            setEditRow(null);
          }}
        />
      )}

      {lancamentosRow && (
        <LancamentosFuncionarioModal
          row={lancamentosRow}
          lancamentos={lancamentosPorFuncComp.get(lancamentosRow.fc.id) ?? []}
          supabase={supabase}
          onClose={() => setLancamentosRow(null)}
          onCriado={(novo) => {
            setLancamentosState((prev) => [...prev, novo]);
          }}
          onAtualizado={(atualizado) => {
            setLancamentosState((prev) =>
              prev.map((l) => (l.id === atualizado.id ? atualizado : l))
            );
          }}
          onExcluido={(id) => {
            setLancamentosState((prev) => prev.filter((l) => l.id !== id));
          }}
        />
      )}
    </div>
  );
}

function SortableTh({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: 1 | -1;
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <th
      onClick={onClick}
      className={`py-2.5 px-3 font-medium select-none cursor-pointer hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap ${
        align === "right" ? "text-right" : ""
      }`}
    >
      {label}
      {active && <span className="ml-1">{dir === 1 ? "▲" : "▼"}</span>}
    </th>
  );
}

function AbrirCompetenciaModal({
  onClose,
  supabase,
  router,
}: {
  onClose: () => void;
  supabase: ReturnType<typeof createClient>;
  router: ReturnType<typeof useRouter>;
}) {
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [diasUteis, setDiasUteis] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setLoading(true);
    setError(null);

    const nDias = diasUteis.trim() === "" ? null : Number(diasUteis);
    if (nDias != null && (!Number.isInteger(nDias) || nDias <= 0 || nDias > 31)) {
      setError("Dias úteis inválido (informe de 1 a 31, ou deixe em branco).");
      setLoading(false);
      return;
    }

    const { data: competencia, error: errComp } = await supabase
      .from("vt_competencias")
      .upsert({ ano, mes }, { onConflict: "ano,mes", ignoreDuplicates: false })
      .select("id")
      .single();

    if (errComp || !competencia) {
      setError(errComp?.message ?? "Não foi possível criar a competência.");
      setLoading(false);
      return;
    }

    // Espelha o mês anterior: acha a competência mais recente antes desta e
    // carrega o setup (valor diário, dias, VR, tipo) de cada funcionário.
    const novoKey = ano * 12 + mes;
    const { data: comps } = await supabase
      .from("vt_competencias")
      .select("id, ano, mes");
    const prev = (comps ?? []).reduce<
      { id: string; ano: number; mes: number } | null
    >((best, c) => {
      const k = c.ano * 12 + c.mes;
      if (k >= novoKey) return best;
      if (best === null || k > best.ano * 12 + best.mes) return c;
      return best;
    }, null);

    const prevMap = new Map<
      string,
      {
        valor_diario: number | null;
        dias_uteis: number | null;
        vr_valor: number | null;
        tipo_vt: "DIARIO" | "MENSAL";
      }
    >();
    if (prev) {
      const { data: prevFc } = await fetchAllRows<{
        funcionario_id: string;
        valor_diario: number | null;
        dias_uteis: number | null;
        vr_valor: number | null;
        tipo_vt: "DIARIO" | "MENSAL";
      }>((from, to) =>
        supabase
          .from("vt_funcionario_competencia")
          .select("funcionario_id, valor_diario, dias_uteis, vr_valor, tipo_vt")
          .eq("competencia_id", prev.id)
          .order("funcionario_id")
          .range(from, to)
      );
      (prevFc ?? []).forEach((fc) =>
        prevMap.set(fc.funcionario_id, {
          valor_diario: fc.valor_diario,
          dias_uteis: fc.dias_uteis,
          vr_valor: fc.vr_valor,
          tipo_vt: fc.tipo_vt,
        })
      );
    }

    const { data: ativos, error: errAtivos } = await fetchAllRows<{
      id: string;
      obra: string | null;
    }>((from, to) =>
      supabase
        .from("rh_funcionarios")
        .select("id, obra")
        .eq("status", "ATIVO")
        .order("id")
        .range(from, to)
    );

    if (errAtivos) {
      setError(msgErro(errAtivos));
      setLoading(false);
      return;
    }

    const rows = (ativos ?? []).map((f) => {
      const p = prevMap.get(f.id);
      return {
        funcionario_id: f.id,
        competencia_id: competencia.id,
        obra_snapshot: f.obra,
        status_no_mes: "ATIVO" as const,
        tipo_vt: (p?.tipo_vt ?? "DIARIO") as "DIARIO" | "MENSAL",
        valor_diario: p?.valor_diario ?? null,
        vr_valor: p?.vr_valor ?? null,
        dias_uteis: p?.dias_uteis ?? nDias,
      };
    });

    const { error: errSnapshot } = await supabase
      .from("vt_funcionario_competencia")
      .upsert(rows, {
        onConflict: "funcionario_id,competencia_id",
        ignoreDuplicates: true,
      });

    if (errSnapshot) {
      setError(errSnapshot.message);
      setLoading(false);
      return;
    }

    // Completa o setup (valor/dia, VR, tipo) do mês anterior nas linhas que já
    // existiam e estão vazias. O upsert acima usa ignoreDuplicates, então não
    // mexe em linha existente; sem isto, reabrir uma competência que foi aberta
    // cedo (antes do mês anterior estar lançado) nunca puxaria VT/VR. Só
    // preenche o que está null — nunca sobrescreve valor já editado.
    const { data: atuais, error: errAtuais } = await fetchAllRows<{
      id: string;
      funcionario_id: string;
      valor_diario: number | null;
      vr_valor: number | null;
      tipo_vt: "DIARIO" | "MENSAL";
    }>((from, to) =>
      supabase
        .from("vt_funcionario_competencia")
        .select("id, funcionario_id, valor_diario, vr_valor, tipo_vt")
        .eq("competencia_id", competencia.id)
        .order("id")
        .range(from, to)
    );

    if (errAtuais) {
      setError(msgErro(errAtuais));
      setLoading(false);
      return;
    }

    const completar = (atuais ?? []).flatMap((fc) => {
      const p = prevMap.get(fc.funcionario_id);
      if (!p) return [];
      const precisaValor = fc.valor_diario == null && p.valor_diario != null;
      const precisaVr = fc.vr_valor == null && p.vr_valor != null;
      if (!precisaValor && !precisaVr) return [];
      const patch: {
        valor_diario?: number | null;
        vr_valor?: number | null;
        tipo_vt?: "DIARIO" | "MENSAL";
      } = {};
      if (precisaValor) {
        patch.valor_diario = p.valor_diario;
        patch.tipo_vt = p.tipo_vt;
      }
      if (precisaVr) patch.vr_valor = p.vr_valor;
      return [{ id: fc.id, patch }];
    });

    if (completar.length > 0) {
      const resultados = await Promise.all(
        completar.map((c) =>
          supabase
            .from("vt_funcionario_competencia")
            .update(c.patch)
            .eq("id", c.id)
        )
      );
      const falha = resultados.find((r) => r.error);
      if (falha?.error) {
        setError(falha.error.message);
        setLoading(false);
        return;
      }
    }

    // Dias úteis do mês: aplica só a quem tem mais de 18 dias (mês cheio); os
    // casos especiais (1, 2 dias, etc.) ficam intactos.
    if (nDias != null) {
      const { error: errDias } = await supabase
        .from("vt_funcionario_competencia")
        .update({ dias_uteis: nDias })
        .eq("competencia_id", competencia.id)
        .gt("dias_uteis", 18);
      if (errDias) {
        setError(errDias.message);
        setLoading(false);
        return;
      }
    }

    // Remove do mês quem foi dispensado (INATIVO) e não tem nenhum movimento de
    // VT — nem lançamento avulso nem apontamento. Sem isto, os dispensados
    // ficam presos no cadastro e a contagem infla a cada import de ativos.
    // Quem tem reembolso/apontamento (finalizados do mês) é mantido.
    const { error: errLimpeza } = await supabase.rpc(
      "vt_limpar_inativos_sem_movimento",
      { p_competencia_id: competencia.id }
    );
    if (errLimpeza) {
      setError(errLimpeza.message);
      setLoading(false);
      return;
    }

    setLoading(false);
    router.push(`/vt/funcionarios?competencia=${competencia.id}`);
    router.refresh();
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 w-full max-w-sm"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
          Abrir competência
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Cria a competência e <strong>espelha o mês anterior</strong> (valor
          diário, dias, VR e tipo de cada funcionário). Informe os dias úteis do
          mês para ajustar quem trabalha o mês cheio.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
              Mês
            </span>
            <select
              value={mes}
              onChange={(e) => setMes(Number(e.target.value))}
              className="input w-full"
            >
              {MESES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
              Ano
            </span>
            <input
              type="number"
              value={ano}
              onChange={(e) => setAno(Number(e.target.value))}
              className="input w-full"
            />
          </label>
        </div>
        <label className="block mt-3">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Dias úteis do mês
          </span>
          <input
            type="number"
            value={diasUteis}
            onChange={(e) => setDiasUteis(e.target.value)}
            placeholder="Ex.: 22"
            className="input w-full"
          />
          <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            Aplica esse número só a quem trabalha o mês cheio (mais de 18 dias). Quem
            tem quantidade menor (casos especiais) não é alterado. Em branco, só
            espelha o mês anterior.
          </span>
        </label>
        {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
          >
            {loading ? "Abrindo..." : "Abrir competência"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Cadastro manual de um funcionário na competência aberta — para admissões
 * no meio do mês, que não entraram no snapshot inicial. Primeiro busca no
 * cadastro de RH (rh_funcionarios) já existente; se ninguém bater com a
 * busca, oferece cadastrar a pessoa na hora (grava em rh_funcionarios,
 * mesma tabela única usada por Férias/ASO — não duplica cadastro em lugar
 * nenhum, só evita ter que trocar de módulo pra registrar uma admissão).
 */
function NovoFuncionarioModal({
  competenciaId,
  funcionarios,
  jaNaCompetencia,
  supabase,
  onClose,
  onCreated,
}: {
  competenciaId: string;
  funcionarios: FuncionarioLite[];
  jaNaCompetencia: Set<string>;
  supabase: ReturnType<typeof createClient>;
  onClose: () => void;
  onCreated: (
    novoFc: FuncionarioCompetencia,
    lancamento: LancamentoLite | null
  ) => void;
}) {
  const [modo, setModo] = useState<"buscar" | "criar">("buscar");
  const [busca, setBusca] = useState("");
  const [selecionado, setSelecionado] = useState<FuncionarioLite | null>(null);

  // Campos do cadastro novo em rh_funcionarios (modo "criar")
  const [novoNome, setNovoNome] = useState("");
  const [novaMatricula, setNovaMatricula] = useState("");
  const [novoCliente, setNovoCliente] = useState("");
  const [novoCargo, setNovoCargo] = useState("");
  const [novoSetor, setNovoSetor] = useState("");
  const [novaAdmissao, setNovaAdmissao] = useState("");

  const [obra, setObra] = useState("");
  const [valorDiario, setValorDiario] = useState("");
  const [diasUteis, setDiasUteis] = useState("");
  const [vrValor, setVrValor] = useState("");
  const [reembolsoInicial, setReembolsoInicial] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidatos = useMemo(() => {
    if (!busca.trim()) return [];
    const q = busca.trim().toUpperCase();
    return funcionarios
      .filter((f) => !jaNaCompetencia.has(f.id))
      .filter(
        (f) => f.nome.toUpperCase().includes(q) || (f.codigo ?? "").includes(q)
      )
      .slice(0, 8);
  }, [busca, funcionarios, jaNaCompetencia]);

  function selecionar(f: FuncionarioLite) {
    setSelecionado(f);
    setObra(f.obra ?? "");
    setBusca(f.nome);
  }

  function irParaCriar() {
    setNovoNome(busca);
    setModo("criar");
    setError(null);
  }

  async function adicionarNaCompetencia(funcionarioId: string) {
    const { data: fc, error: errFc } = await supabase
      .from("vt_funcionario_competencia")
      .insert({
        funcionario_id: funcionarioId,
        competencia_id: competenciaId,
        obra_snapshot: obra || null,
        status_no_mes: "ATIVO",
        tipo_vt: "DIARIO",
        valor_diario: valorDiario === "" ? null : Number(valorDiario),
        dias_uteis: diasUteis === "" ? null : Number(diasUteis),
        vr_valor: vrValor === "" ? null : Number(vrValor),
      })
      .select(
        "id, funcionario_id, competencia_id, obra_snapshot, status_no_mes, tipo_vt, valor_diario, dias_uteis, valor_total, vr_valor"
      )
      .single();

    if (errFc || !fc) {
      setError(errFc?.message ?? "Erro ao cadastrar na competência.");
      return null;
    }

    let lancamento: LancamentoLite | null = null;
    if (reembolsoInicial !== "") {
      const { data: l, error: errL } = await supabase
        .from("vt_lancamentos")
        .insert({
          func_comp_id: fc.id,
          data: new Date().toISOString().slice(0, 10),
          valor: Math.abs(Number(reembolsoInicial)),
          motivo: "Reembolso VT",
          cobrado_cliente: true,
        })
        .select("id, func_comp_id, data, valor, motivo, cobrado_cliente")
        .single();
      if (!errL) lancamento = l;
    }

    return { fc: fc as FuncionarioCompetencia, lancamento };
  }

  async function handleConfirmExistente() {
    if (!selecionado) {
      setError("Selecione um funcionário na busca.");
      return;
    }
    setLoading(true);
    setError(null);
    const result = await adicionarNaCompetencia(selecionado.id);
    setLoading(false);
    if (result) onCreated(result.fc, result.lancamento);
  }

  async function handleCriarECadastrar() {
    if (!novoNome.trim()) {
      setError("Informe o nome do funcionário.");
      return;
    }
    const matrRaw = novaMatricula.trim();
    if (!/^\d+$/.test(matrRaw)) {
      setError(
        "Informe a matrícula (só números) — ela é necessária para casar o apontamento na importação."
      );
      return;
    }
    // Código no padrão do banco: zero-padded em 6 dígitos.
    const codigo = matrRaw.padStart(6, "0");
    setLoading(true);
    setError(null);

    // Impede matrícula duplicada (o casamento do apontamento é por código).
    const { data: jaExiste } = await supabase
      .from("rh_funcionarios")
      .select("nome")
      .eq("codigo", codigo)
      .maybeSingle();
    if (jaExiste) {
      setError(
        `Já existe um funcionário com a matrícula ${matrRaw} (${jaExiste.nome}).`
      );
      setLoading(false);
      return;
    }

    const { data: novoFuncionario, error: errNovo } = await supabase
      .from("rh_funcionarios")
      .insert({
        codigo,
        nome: novoNome.trim(),
        cliente_razao_social: novoCliente.trim() || null,
        obra: obra.trim() || null,
        cargo: novoCargo.trim() || null,
        setor: novoSetor.trim() || null,
        admissao: novaAdmissao || null,
        status: "ATIVO",
      })
      .select("id")
      .single();

    if (errNovo || !novoFuncionario) {
      setError(errNovo?.message ?? "Erro ao cadastrar funcionário.");
      setLoading(false);
      return;
    }

    const result = await adicionarNaCompetencia(novoFuncionario.id);
    setLoading(false);
    if (result) onCreated(result.fc, result.lancamento);
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 w-full max-w-md"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
          Novo funcionário na competência
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Para admissões no meio do mês.{" "}
          {modo === "buscar"
            ? "Busque primeiro — se a pessoa já tem cadastro de RH, é só selecionar."
            : "Cadastro novo no RH — vale pra todos os módulos (Férias, ASO, VT), não só o VT."}
        </p>

        {modo === "buscar" ? (
          <div className="space-y-3">
            <div className="relative">
              <label className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Funcionário
              </label>
              <input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setSelecionado(null);
                }}
                placeholder="Buscar por nome ou matrícula..."
                className="input w-full"
              />
              {candidatos.length > 0 && !selecionado && (
                <div className="absolute z-10 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                  {candidatos.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => selecionar(f)}
                      className="block w-full text-left px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {f.nome}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">{f.codigo}</span>
                    </button>
                  ))}
                </div>
              )}
              {busca.trim().length > 1 && candidatos.length === 0 && !selecionado && (
                <div className="mt-2 flex items-center justify-between rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Ninguém encontrado com esse nome/matrícula.
                  </span>
                  <button
                    onClick={irParaCriar}
                    className="text-xs font-semibold text-agos-green-dark dark:text-agos-green-light hover:underline whitespace-nowrap ml-2"
                  >
                    + Cadastrar novo
                  </button>
                </div>
              )}
            </div>

            {selecionado && (
              <CamposCompetencia
                obra={obra}
                setObra={setObra}
                valorDiario={valorDiario}
                setValorDiario={setValorDiario}
                diasUteis={diasUteis}
                setDiasUteis={setDiasUteis}
                vrValor={vrValor}
                setVrValor={setVrValor}
                reembolsoInicial={reembolsoInicial}
                setReembolsoInicial={setReembolsoInicial}
              />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <button
              onClick={() => {
                setModo("buscar");
                setError(null);
              }}
              className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:underline"
            >
              ← Voltar pra busca
            </button>
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Nome
              </span>
              <input
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                className="input w-full"
              />
            </label>
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Matrícula
              </span>
              <input
                value={novaMatricula}
                onChange={(e) => setNovaMatricula(e.target.value)}
                placeholder="Ex: 9552"
                inputMode="numeric"
                className="input w-full"
              />
              <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                Obrigatória — é por ela que o apontamento casa na importação.
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                  Cliente
                </span>
                <input
                  value={novoCliente}
                  onChange={(e) => setNovoCliente(e.target.value)}
                  placeholder="Ex: GEOSONDA"
                  className="input w-full"
                />
              </label>
              <label className="block">
                <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                  Cargo
                </span>
                <input
                  value={novoCargo}
                  onChange={(e) => setNovoCargo(e.target.value)}
                  className="input w-full"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                  Setor
                </span>
                <input
                  value={novoSetor}
                  onChange={(e) => setNovoSetor(e.target.value)}
                  className="input w-full"
                />
              </label>
              <label className="block">
                <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                  Admissão
                </span>
                <input
                  type="date"
                  value={novaAdmissao}
                  onChange={(e) => setNovaAdmissao(e.target.value)}
                  className="input w-full"
                />
              </label>
            </div>

            <CamposCompetencia
              obra={obra}
              setObra={setObra}
              valorDiario={valorDiario}
              setValorDiario={setValorDiario}
              diasUteis={diasUteis}
              setDiasUteis={setDiasUteis}
              vrValor={vrValor}
              setVrValor={setVrValor}
              reembolsoInicial={reembolsoInicial}
              setReembolsoInicial={setReembolsoInicial}
            />
          </div>
        )}

        {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          {modo === "buscar" ? (
            <button
              onClick={handleConfirmExistente}
              disabled={loading || !selecionado}
              className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
            >
              {loading ? "Salvando..." : "Adicionar à competência"}
            </button>
          ) : (
            <button
              onClick={handleCriarECadastrar}
              disabled={loading}
              className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
            >
              {loading ? "Salvando..." : "Cadastrar e adicionar"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function CamposCompetencia({
  obra,
  setObra,
  valorDiario,
  setValorDiario,
  diasUteis,
  setDiasUteis,
  vrValor,
  setVrValor,
  reembolsoInicial,
  setReembolsoInicial,
}: {
  obra: string;
  setObra: (v: string) => void;
  valorDiario: string;
  setValorDiario: (v: string) => void;
  diasUteis: string;
  setDiasUteis: (v: string) => void;
  vrValor: string;
  setVrValor: (v: string) => void;
  reembolsoInicial: string;
  setReembolsoInicial: (v: string) => void;
}) {
  return (
    <>
      <label className="block">
        <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
          Obra
        </span>
        <input
          value={obra}
          onChange={(e) => setObra(e.target.value)}
          className="input w-full"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Valor diário VT (R$)
          </span>
          <input
            type="number"
            step="0.01"
            value={valorDiario}
            onChange={(e) => setValorDiario(e.target.value)}
            className="input w-full"
          />
        </label>
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Dias
          </span>
          <input
            type="number"
            value={diasUteis}
            onChange={(e) => setDiasUteis(e.target.value)}
            className="input w-full"
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            VR do mês (R$)
          </span>
          <input
            type="number"
            step="0.01"
            value={vrValor}
            onChange={(e) => setVrValor(e.target.value)}
            className="input w-full"
          />
        </label>
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Reembolso VT (opcional)
          </span>
          <input
            type="number"
            step="0.01"
            value={reembolsoInicial}
            onChange={(e) => setReembolsoInicial(e.target.value)}
            placeholder="0,00"
            className="input w-full"
          />
        </label>
      </div>
    </>
  );
}

function EditFuncCompModal({
  row,
  supabase,
  obraClienteMap,
  onClose,
  onSaved,
}: {
  row: Row;
  supabase: ReturnType<typeof createClient>;
  obraClienteMap: Map<string, ObraCliente>;
  onClose: () => void;
  onSaved: (
    updated: FuncionarioCompetencia,
    clienteUpdate?: {
      funcionarioId: string;
      obra: string;
      cliente_codigo: string;
      cliente_razao_social: string;
    }
  ) => void;
}) {
  const [obra, setObra] = useState(row.fc.obra_snapshot ?? "");
  const [tipoVt, setTipoVt] = useState(row.fc.tipo_vt);
  const [valorDiario, setValorDiario] = useState(
    row.fc.valor_diario?.toString() ?? ""
  );
  const [diasUteis, setDiasUteis] = useState(row.fc.dias_uteis?.toString() ?? "");
  const [vrValor, setVrValor] = useState(row.fc.vr_valor?.toString() ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cliente que a obra escolhida deveria ter, e se difere do cadastro atual.
  const obraTrim = obra.trim();
  const clienteResolvido = obraTrim ? obraClienteMap.get(obraTrim) : undefined;
  const clienteDifere =
    !!clienteResolvido &&
    (clienteResolvido.codigo !== (row.f?.cliente_codigo ?? "").trim() ||
      clienteResolvido.razao !== (row.f?.cliente_razao_social ?? "").trim());

  async function handleSave() {
    setLoading(true);
    setError(null);

    const { data, error: err } = await supabase
      .from("vt_funcionario_competencia")
      .update({
        obra_snapshot: obra || null,
        tipo_vt: tipoVt,
        valor_diario: valorDiario === "" ? null : Number(valorDiario),
        dias_uteis: diasUteis === "" ? null : Number(diasUteis),
        vr_valor: vrValor === "" ? null : Number(vrValor),
      })
      .eq("id", row.fc.id)
      .select(
        "id, funcionario_id, competencia_id, obra_snapshot, status_no_mes, tipo_vt, valor_diario, dias_uteis, valor_total, vr_valor"
      )
      .single();

    if (err || !data) {
      setLoading(false);
      setError(err?.message ?? "Erro ao salvar.");
      return;
    }

    // Alinha o cadastro do funcionário ao cliente da obra escolhida (código +
    // razão), para não ficar com o cliente da obra anterior após transferência.
    let clienteUpdate:
      | {
          funcionarioId: string;
          obra: string;
          cliente_codigo: string;
          cliente_razao_social: string;
        }
      | undefined;
    if (row.f && clienteResolvido && clienteDifere) {
      const { error: errF } = await supabase
        .from("rh_funcionarios")
        .update({
          obra: obraTrim,
          cliente_codigo: clienteResolvido.codigo,
          cliente_razao_social: clienteResolvido.razao,
        })
        .eq("id", row.f.id);
      if (errF) {
        setLoading(false);
        setError(
          "VT salvo, mas falhou ao atualizar o cliente no cadastro: " +
            errF.message
        );
        return;
      }
      clienteUpdate = {
        funcionarioId: row.f.id,
        obra: obraTrim,
        cliente_codigo: clienteResolvido.codigo,
        cliente_razao_social: clienteResolvido.razao,
      };
    }

    setLoading(false);
    onSaved(data as FuncionarioCompetencia, clienteUpdate);
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 w-full max-w-sm"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
          Editar VT
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          {row.f?.nome}
        </p>
        <div className="space-y-3">
          <label className="block">
            <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
              Obra
            </span>
            <input
              value={obra}
              onChange={(e) => setObra(e.target.value)}
              list="obras-conhecidas"
              className="input w-full"
            />
            <datalist id="obras-conhecidas">
              {Array.from(obraClienteMap.keys())
                .sort((a, b) => a.localeCompare(b, "pt-BR"))
                .map((o) => (
                  <option key={o} value={o} />
                ))}
            </datalist>
            {obraTrim &&
              (clienteResolvido ? (
                <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Cliente: {" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {clienteResolvido.razao || clienteResolvido.codigo}
                  </strong>
                  {clienteDifere && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {" "}
                      — será atualizado no cadastro ao salvar
                    </span>
                  )}
                </span>
              ) : (
                <span className="mt-1 block text-[11px] text-amber-600 dark:text-amber-400">
                  Cliente não encontrado para esta obra — o cliente atual será
                  mantido.
                </span>
              ))}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Tipo
              </span>
              <select
                value={tipoVt}
                onChange={(e) =>
                  setTipoVt(e.target.value as "DIARIO" | "MENSAL")
                }
                className="input w-full"
              >
                <option value="DIARIO">Diário</option>
                <option value="MENSAL">Mensal</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Dias
              </span>
              <input
                type="number"
                value={diasUteis}
                onChange={(e) => setDiasUteis(e.target.value)}
                className="input w-full"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                Valor {tipoVt === "DIARIO" ? "diário" : "mensal"} (R$)
              </span>
              <input
                type="number"
                step="0.01"
                value={valorDiario}
                onChange={(e) => setValorDiario(e.target.value)}
                className="input w-full"
              />
            </label>
            <label className="block">
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                VR do mês (R$)
              </span>
              <input
                type="number"
                step="0.01"
                value={vrValor}
                onChange={(e) => setVrValor(e.target.value)}
                className="input w-full"
              />
            </label>
          </div>
        </div>
        {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={loading}
            className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
          >
            {loading ? "Salvando..." : "Salvar alterações"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Histórico de lançamentos avulsos (VT/VR) de um funcionário na competência
 * — lista, edita, exclui e permite adicionar novo, tudo num só lugar. Editar
 * é só pra corrigir erro de digitação; um novo pagamento avulso no mês deve
 * virar um lançamento novo (mantém o histórico de quando cada um foi pago,
 * útil pra conferir com a NF do cliente depois).
 */
function LancamentosFuncionarioModal({
  row,
  lancamentos,
  supabase,
  onClose,
  onCriado,
  onAtualizado,
  onExcluido,
}: {
  row: Row;
  lancamentos: LancamentoLite[];
  supabase: ReturnType<typeof createClient>;
  onClose: () => void;
  onCriado: (novo: LancamentoLite) => void;
  onAtualizado: (atualizado: LancamentoLite) => void;
  onExcluido: (id: string) => void;
}) {
  const [editando, setEditando] = useState<LancamentoLite | null>(null);
  const [criandoNovo, setCriandoNovo] = useState(false);

  async function handleDelete(id: string) {
    if (!confirm("Excluir este lançamento?")) return;
    const { error } = await supabase.from("vt_lancamentos").delete().eq("id", id);
    if (error) {
      alert(error.message);
      return;
    }
    onExcluido(id);
  }

  const ordenados = [...lancamentos].sort((a, b) => (a.data < b.data ? 1 : -1));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 w-full max-w-lg"
      >
        <div className="flex items-start justify-between mb-1">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Lançamentos avulsos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {row.f?.nome} — {row.fc.obra_snapshot}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 text-lg leading-none"
          >
            ×
          </button>
        </div>

        {ordenados.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500 py-4">
            Nenhum lançamento ainda.
          </p>
        ) : (
          <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-slate-100 dark:border-slate-800">
            <table className="w-full text-sm">
              <tbody>
                {ordenados.map((l) => (
                  <tr
                    key={l.id}
                    className="border-b border-slate-50 dark:border-slate-800/60 last:border-0"
                  >
                    <td className="py-2 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {fmtDate(l.data)}
                    </td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {l.motivo}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold whitespace-nowrap ${
                        l.valor < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {fmtMoeda(l.valor)}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => setEditando(l)}
                        className="text-xs font-semibold text-agos-green-dark dark:text-agos-green-light hover:underline mr-2.5"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDelete(l.id)}
                        className="text-slate-400 hover:text-red-500 text-sm px-1"
                        title="Excluir"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {criandoNovo ? (
          <NovoLancamentoForm
            funcCompId={row.fc.id}
            supabase={supabase}
            onCancel={() => setCriandoNovo(false)}
            onSaved={(novo) => {
              onCriado(novo);
              setCriandoNovo(false);
            }}
          />
        ) : (
          <button
            onClick={() => setCriandoNovo(true)}
            className="mt-4 text-xs font-semibold text-agos-green-dark dark:text-agos-green-light hover:underline"
          >
            + Novo lançamento
          </button>
        )}

        {editando && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <EditLancamentoForm
              lancamento={editando}
              supabase={supabase}
              onCancel={() => setEditando(null)}
              onSaved={(atualizado) => {
                onAtualizado(atualizado);
                setEditando(null);
              }}
            />
          </div>
        )}

        <div className="flex justify-end mt-5">
          <button
            onClick={onClose}
            className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

function NovoLancamentoForm({
  funcCompId,
  supabase,
  onCancel,
  onSaved,
}: {
  funcCompId: string;
  supabase: ReturnType<typeof createClient>;
  onCancel: () => void;
  onSaved: (lancamento: LancamentoLite) => void;
}) {
  const [motivo, setMotivo] = useState<(typeof MOTIVO_OPCOES)[number]>(
    "Reembolso VT"
  );
  const [valor, setValor] = useState("");
  const [cobradoCliente, setCobradoCliente] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (!valor) {
      setError("Informe o valor.");
      return;
    }
    setLoading(true);
    setError(null);

    const valorNum = Number(valor);
    const isDesconto = motivo.startsWith("Desconto");
    const { data, error: err } = await supabase
      .from("vt_lancamentos")
      .insert({
        func_comp_id: funcCompId,
        data: new Date().toISOString().slice(0, 10),
        valor: isDesconto ? -Math.abs(valorNum) : Math.abs(valorNum),
        motivo,
        cobrado_cliente: cobradoCliente,
      })
      .select("id, func_comp_id, data, valor, motivo, cobrado_cliente")
      .single();

    setLoading(false);
    if (err || !data) {
      setError(err?.message ?? "Erro ao salvar.");
      return;
    }
    onSaved(data);
  }

  return (
    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Motivo
          </span>
          <select
            value={motivo}
            onChange={(e) =>
              setMotivo(e.target.value as (typeof MOTIVO_OPCOES)[number])
            }
            className="input w-full"
          >
            {MOTIVO_OPCOES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Valor (R$)
          </span>
          <input
            type="number"
            step="0.01"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="0,00"
            className="input w-full"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={cobradoCliente}
          onChange={(e) => setCobradoCliente(e.target.checked)}
        />
        Cobrar do cliente na próxima NF
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          Cancelar
        </button>
        <button
          onClick={handleSave}
          disabled={loading}
          className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
        >
          {loading ? "Salvando..." : "Salvar lançamento"}
        </button>
      </div>
    </div>
  );
}

function EditLancamentoForm({
  lancamento,
  supabase,
  onCancel,
  onSaved,
}: {
  lancamento: LancamentoLite;
  supabase: ReturnType<typeof createClient>;
  onCancel: () => void;
  onSaved: (atualizado: LancamentoLite) => void;
}) {
  const motivoInicial = (MOTIVO_OPCOES as readonly string[]).includes(
    lancamento.motivo ?? ""
  )
    ? (lancamento.motivo as (typeof MOTIVO_OPCOES)[number])
    : "Reembolso VT";

  const [motivo, setMotivo] = useState<(typeof MOTIVO_OPCOES)[number]>(motivoInicial);
  const [valor, setValor] = useState(Math.abs(lancamento.valor).toString());
  const [data, setData] = useState(lancamento.data);
  const [cobradoCliente, setCobradoCliente] = useState(lancamento.cobrado_cliente);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (!valor) {
      setError("Informe o valor.");
      return;
    }
    setLoading(true);
    setError(null);

    const valorNum = Number(valor);
    const isDesconto = motivo.startsWith("Desconto");
    const { data: updated, error: err } = await supabase
      .from("vt_lancamentos")
      .update({
        data,
        valor: isDesconto ? -Math.abs(valorNum) : Math.abs(valorNum),
        motivo,
        cobrado_cliente: cobradoCliente,
      })
      .eq("id", lancamento.id)
      .select("id, func_comp_id, data, valor, motivo, cobrado_cliente")
      .single();

    setLoading(false);
    if (err || !updated) {
      setError(err?.message ?? "Erro ao salvar.");
      return;
    }
    onSaved(updated);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        Editando lançamento
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Data
          </span>
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="input w-full"
          />
        </label>
        <label className="block">
          <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
            Motivo
          </span>
          <select
            value={motivo}
            onChange={(e) =>
              setMotivo(e.target.value as (typeof MOTIVO_OPCOES)[number])
            }
            className="input w-full"
          >
            {MOTIVO_OPCOES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="block text-[13px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
          Valor (R$)
        </span>
        <input
          type="number"
          step="0.01"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className="input w-full"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={cobradoCliente}
          onChange={(e) => setCobradoCliente(e.target.checked)}
        />
        Cobrar do cliente na próxima NF
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg px-3.5 py-2 hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          Cancelar
        </button>
        <button
          onClick={handleSave}
          disabled={loading}
          className="bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-white text-xs font-medium rounded-lg px-3.5 py-2 disabled:opacity-60"
        >
          {loading ? "Salvando..." : "Salvar alterações"}
        </button>
      </div>
    </div>
  );
}
