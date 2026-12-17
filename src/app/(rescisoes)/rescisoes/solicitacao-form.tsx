"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  DEVOLUCAO_ITENS,
  HORAS_CAMPOS,
  TIPOS,
  semAvisoPrevio,
  asoDispensado,
  dataAbandono,
  fmtData,
  temSeguro,
  tipoInfo,
  type AvisoPrevio,
  type RescisaoRow,
  type TipoRescisao,
} from "@/lib/rescisoes/regras";
import { enviarArquivo } from "@/lib/rescisoes/upload-client";
import { btnPrimario, btnSecundario, card, label } from "./ui";

type Func = {
  id: string;
  nome: string;
  codigo: string | null;
  cargo: string | null;
  obra: string | null;
  cliente: string | null;
  admissao: string | null;
};

type Linha = { tipo: "beneficio" | "desconto"; descricao: string; valor: string };

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function valorTexto(n: number) {
  return n ? n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
}

export default function SolicitacaoForm({ editar }: { editar?: RescisaoRow }) {
  const router = useRouter();
  const [func, setFunc] = useState<Func | null>(
    editar
      ? {
          id: editar.funcionario_id ?? "",
          nome: editar.func_nome,
          codigo: editar.func_codigo,
          cargo: editar.func_cargo,
          obra: editar.func_obra,
          cliente: editar.func_cliente,
          admissao: editar.func_admissao,
        }
      : null
  );
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<Func[]>([]);
  const [buscando, setBuscando] = useState(false);

  const [tipo, setTipo] = useState<TipoRescisao>(editar?.tipo ?? "sem_justa_causa");
  const [aviso, setAviso] = useState<AvisoPrevio>(editar?.aviso_previo ?? "indenizado");
  // No abandono, a data do formulário é a do envio do telegrama.
  const [data, setData] = useState((editar?.tipo === "abandono" ? editar.data_telegrama : editar?.data_desligamento) ?? "");
  const [telegrama, setTelegrama] = useState<File | null>(null);
  const [motivo, setMotivo] = useState(editar?.motivo ?? "");
  const [horas, setHoras] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(editar?.horas ?? {}).map(([k, v]) => [k, String(v).replace(".", ",")]))
  );
  const [linhas, setLinhas] = useState<Linha[]>(
    editar?.itens.map((i) => ({ tipo: i.tipo, descricao: i.descricao, valor: valorTexto(i.valor) })) ?? []
  );
  const [devolucao, setDevolucao] = useState<Record<string, boolean>>(editar?.devolucao ?? {});
  const [obs, setObs] = useState(editar?.observacoes ?? "");
  const [anexos, setAnexos] = useState<File[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Busca de funcionário (ativos), com espera curta entre teclas.
  useEffect(() => {
    if (func || busca.trim().length < 2) return;
    const t = setTimeout(async () => {
      setBuscando(true);
      const { data } = await createClient().rpc("rescisao_buscar_funcionarios", { q: busca.trim() });
      setResultados((data as Func[]) ?? []);
      setBuscando(false);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, func]);

  // Término de experiência normalmente não tem aviso prévio.
  function escolherTipo(t: TipoRescisao) {
    setTipo(t);
    if (semAvisoPrevio(t)) setAviso("nao_se_aplica");
    else if (aviso === "nao_se_aplica") setAviso("indenizado");
  }

  async function enviar() {
    setErro(null);
    if (!func) return setErro("Escolha o funcionário.");
    const abandono = tipo === "abandono";
    if (!data) return setErro(abandono ? "Informe a data de envio do telegrama." : "Informe a data da dispensa.");
    if (abandono && !editar && !telegrama) return setErro("Anexe o comprovante do telegrama enviado.");
    if (tipo === "justa_causa" && !motivo.trim())
      return setErro("Na justa causa, descreva o motivo: ele vai impresso no comunicado.");
    setSalvando(true);
    try {
      const res = await fetch("/api/rescisoes", {
        method: editar ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editar?.id,
          funcionarioId: func.id,
          tipo,
          avisoPrevio: aviso,
          dataDesligamento: abandono ? undefined : data,
          dataTelegrama: abandono ? data : undefined,
          motivo,
          horas,
          itens: linhas,
          devolucao,
          observacoes: obs,
        }),
      });
      const j = await res.json();
      if (!res.ok) {
        if (j.id && res.status === 409) {
          setErro(j.error);
          return;
        }
        throw new Error(j.error ?? "Erro ao enviar.");
      }
      if (abandono && telegrama) await enviarArquivo(j.id, "aviso", telegrama);
      for (const f of anexos) await enviarArquivo(j.id, "anexo", f);
      router.push(`/rescisoes/${j.id}`);
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  }

  const info = tipoInfo(tipo);
  const checklist = [
    info.docInicial ? `${info.docInicial}${info.gerado ? " (o sistema gera)" : ""}` : null,
    tipo === "justa_causa" ? "Advertências e suspensões (anexe aqui)" : null,
    "TRCT",
    "Comprovante de pagamento",
    "Documentos assinados pelo funcionário",
    tipo === "abandono"
      ? null
      : func && data && asoDispensado(func.admissao, data)
        ? "ASO demissional: dispensado (menos de 3 meses de casa)"
        : "ASO demissional (pode vir depois)",
    "Extrato do FGTS",
    temSeguro(tipo) ? "Guias do seguro-desemprego" : null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-6">
      <div>
        <Link href={editar ? `/rescisoes/${editar.id}` : "/rescisoes"} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
          ← {editar ? "Voltar à rescisão" : "Rescisões"}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-2">
          {editar ? "Editar solicitação" : "Nova solicitação de rescisão"}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Confira os dados antes de enviar: em seguida você já baixa o aviso para colher a assinatura.
        </p>
      </div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-6 items-start">
        <div className="space-y-6">
          {/* Funcionário + desligamento */}
          <section className={`${card} p-5 space-y-5`}>
            <div>
              <span className={label}>Funcionário</span>
              {func ? (
                <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <span className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[13px] font-semibold text-slate-600 dark:text-slate-200">
                    {iniciais(func.nome)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {func.nome} · Mat. {func.codigo ?? "—"}
                    </div>
                    <div className="text-[13px] text-slate-500">
                      {func.cargo ?? "—"} · {func.obra ?? "—"} · admitido em {fmtData(func.admissao)}
                    </div>
                  </div>
                  {!editar && (
                    <button onClick={() => setFunc(null)} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                      Trocar
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative">
                  <input
                    autoFocus
                    className="input"
                    placeholder="Digite o nome ou a matrícula…"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                  />
                  {busca.trim().length >= 2 && (
                    <div className="absolute z-10 left-0 right-0 mt-1 max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
                      {buscando && <div className="px-3 py-2 text-[13px] text-slate-400">Buscando…</div>}
                      {!buscando && resultados.length === 0 && (
                        <div className="px-3 py-2 text-[13px] text-slate-400">Nenhum funcionário ativo encontrado.</div>
                      )}
                      {resultados.map((r) => (
                        <button
                          key={r.id}
                          onClick={() => {
                            setFunc(r);
                            setBusca("");
                            setResultados([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {r.nome} <span className="text-slate-400 font-normal">· {r.codigo}</span>
                          </div>
                          <div className="text-[12px] text-slate-500">
                            {r.cargo ?? "—"} · {r.obra ?? "—"}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <span className={label}>Tipo de desligamento</span>
              <div className="grid sm:grid-cols-2 gap-2">
                {TIPOS.map((t) => {
                  const on = t.id === tipo;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => escolherTipo(t.id)}
                      className={`flex gap-3 items-start p-3 rounded-lg border text-left transition ${on ? "border-[#8BAB3E] bg-[#F7FAF0] dark:bg-[#1f2714]" : "border-slate-200 dark:border-slate-700 hover:border-slate-300"}`}
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded-full shrink-0 ${on ? "border-[5px] border-[#6A8A2E]" : "border-[1.5px] border-slate-300"}`} />
                      <span>
                        <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">{t.label}</span>
                        <span className="block text-[12px] text-slate-500">{t.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <span className={label}>Aviso prévio</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
                  {(["indenizado", "trabalhado", "nao_se_aplica"] as AvisoPrevio[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAviso(a)}
                      className={`px-3 py-1.5 text-[13px] rounded-md ${aviso === a ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium" : "text-slate-600 dark:text-slate-300"}`}
                    >
                      {a === "indenizado" ? "Indenizado" : a === "trabalhado" ? "Trabalhado" : "Não se aplica"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={label} htmlFor="data">
                  {tipo === "abandono" ? "Data de envio do telegrama" : "Data da dispensa"}
                </label>
                <input id="data" type="date" className="input" value={data} onChange={(e) => setData(e.target.value)} />
                {tipo === "abandono" && data && (
                  <p className="text-[12px] text-slate-500 mt-1">O abandono pode ser confirmado a partir de {fmtData(dataAbandono(data))} (30 dias).</p>
                )}
              </div>
            </div>

            <div>
              <label className={label} htmlFor="motivo">
                Motivo{tipo === "justa_causa" ? " (obrigatório, vai impresso no comunicado)" : ""}
              </label>
              <textarea
                id="motivo"
                rows={tipo === "justa_causa" ? 3 : 2}
                className="input"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder={
                  tipo === "justa_causa"
                    ? "Ex.: faltas reiteradas sem justificativa (desídia), após advertências em 05/11 e 19/11 e suspensão em 02/12"
                    : "Ex.: fim da etapa de estrutura"
                }
              />
            </div>

            {!editar && tipo === "abandono" && (
              <div>
                <span className={label}>Comprovante do telegrama (obrigatório)</span>
                <label className="flex flex-col items-center justify-center gap-1 p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 text-center">
                  <span className="text-sm text-slate-700 dark:text-slate-200">{telegrama ? telegrama.name : "Escolher arquivo"}</span>
                  <span className="text-[12px] text-slate-400">Comprovante de envio do telegrama. PDF ou foto.</span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => setTelegrama(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            )}

            {!editar && (
              <div>
                <span className={label}>Anexos (opcional)</span>
                <label className="flex flex-col items-center justify-center gap-1 p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 text-center">
                  <span className="text-sm text-slate-700 dark:text-slate-200">Escolher arquivos</span>
                  <span className="text-[12px] text-slate-400">Pedido de demissão, advertências, etc. PDF ou foto.</span>
                  <input
                    type="file"
                    multiple
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => setAnexos([...anexos, ...Array.from(e.target.files ?? [])])}
                  />
                </label>
                {anexos.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {anexos.map((f, i) => (
                      <li key={i} className="flex justify-between text-[13px] text-slate-600 dark:text-slate-300">
                        {f.name}
                        <button onClick={() => setAnexos(anexos.filter((_, j) => j !== i))} className="text-slate-400 hover:text-slate-900">
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* Lançamentos */}
          <section className={`${card} p-5 space-y-5`}>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Lançamentos para a rescisão</h2>
              <p className="text-[13px] text-slate-500">Horas, faltas, benefícios e descontos do período que ainda não estão no ponto.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {HORAS_CAMPOS.map((h) => (
                <div key={h.key}>
                  <label className={label} htmlFor={h.key}>
                    {h.label}
                  </label>
                  <div className="relative">
                    <input
                      id={h.key}
                      inputMode="decimal"
                      className="input pr-7"
                      value={horas[h.key] ?? ""}
                      onChange={(e) => setHoras({ ...horas, [h.key]: e.target.value.replace(/[^\d,.]/g, "") })}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">h</span>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <span className={label}>Benefícios e descontos</span>
              <div className="space-y-2">
                {linhas.map((l, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <select
                      className={`input max-w-[130px] ${l.tipo === "desconto" ? "text-[#9B2C2C]" : "text-[#4F6B1F]"}`}
                      value={l.tipo}
                      onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, tipo: e.target.value as Linha["tipo"] } : x)))}
                    >
                      <option value="desconto">Desconto</option>
                      <option value="beneficio">Benefício</option>
                    </select>
                    <input
                      className="input flex-1"
                      placeholder="Descrição (ex.: EPI não devolvido)"
                      value={l.descricao}
                      onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))}
                    />
                    <div className="relative w-32">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">R$</span>
                      <input
                        inputMode="decimal"
                        className="input pl-8"
                        value={l.valor}
                        onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, valor: e.target.value.replace(/[^\d,.]/g, "") } : x)))}
                      />
                    </div>
                    <button onClick={() => setLinhas(linhas.filter((_, j) => j !== i))} className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Remover">
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setLinhas([...linhas, { tipo: "desconto", descricao: "", valor: "" }])}
                  className="text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 px-1 py-1"
                >
                  + Adicionar benefício ou desconto
                </button>
              </div>
            </div>

            <div>
              <span className={label}>Devolução de itens</span>
              <div className="flex flex-wrap gap-4">
                {DEVOLUCAO_ITENS.map((d) => (
                  <label key={d.key} className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={!!devolucao[d.key]} onChange={(e) => setDevolucao({ ...devolucao, [d.key]: e.target.checked })} />
                    {d.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className={label} htmlFor="obs">
                Observações para o RH
              </label>
              <textarea id="obs" rows={3} className="input" value={obs} onChange={(e) => setObs(e.target.value)} />
            </div>
          </section>

          {erro && <div className="rounded-lg bg-[#FBE9E9] text-[#9B2C2C] px-4 py-3 text-sm">{erro}</div>}

          <div className="flex justify-end gap-2">
            <Link href={editar ? `/rescisoes/${editar.id}` : "/rescisoes"} className={btnSecundario}>
              Cancelar
            </Link>
            <button onClick={enviar} disabled={salvando} className={btnPrimario}>
              {salvando ? "Enviando…" : editar ? "Salvar alterações" : "Abrir solicitação"}
            </button>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-32">
          <div className={`${card} p-5`}>
            <h3 className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">Documentos que serão pedidos</h3>
            <p className="text-[12px] text-slate-500 mt-0.5 mb-3">Para {info.label.toLowerCase()}:</p>
            <ul className="space-y-1.5">
              {checklist.map((c) => (
                <li key={c} className="flex gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                  <span className="text-slate-300">•</span>
                  {c}
                </li>
              ))}
            </ul>
            <p className={`mt-3 text-[12px] rounded-lg px-3 py-2 ${temSeguro(tipo) ? "bg-[#EEF3E2] text-[#4F6B1F]" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
              {temSeguro(tipo)
                ? "Este tipo dá direito a seguro-desemprego: as guias entram na lista."
                : "Sem direito a seguro-desemprego: a etapa fica desabilitada nesta rescisão."}
            </p>
          </div>
          {!editar && (
            <div className={`${card} p-5`}>
              <h3 className="text-[14px] font-semibold text-slate-900 dark:text-slate-100 mb-3">Depois de enviar</h3>
              <ol className="space-y-2.5">
                {(tipo === "abandono"
                  ? [
                      "O sistema conta 30 dias a partir do telegrama.",
                      "Se o funcionário voltar antes, clique em “Funcionário voltou” na rescisão.",
                      "No 30º dia o RH recebe o aviso e confirma o abandono; o prazo de pagamento começa a contar.",
                      "O RH faz a rescisão e você confere antes do pagamento.",
                    ]
                  : [
                      "O sistema gera o aviso com os dados do funcionário para você baixar.",
                      "Você colhe a assinatura e anexa o aviso assinado. O RH começa o cálculo.",
                      "O RH faz a rescisão e você confere antes do pagamento.",
                      "O ASO pode ser anexado quando sair da clínica; só é cobrado no fim.",
                    ]
                ).map((t, i) => (
                  <li key={i} className="flex gap-2.5 text-[13px] text-slate-600 dark:text-slate-300">
                    <span className="w-5 h-5 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold flex items-center justify-center">{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
