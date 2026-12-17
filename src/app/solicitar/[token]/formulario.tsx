"use client";

import { useEffect, useState } from "react";
import { reduzirImagem } from "@/lib/rescisoes/upload-client";
import { DEVOLUCAO_ITENS, HORAS_CAMPOS, TIPOS, dataAbandono, fmtData, semAvisoPrevio, type AvisoPrevio, type TipoRescisao } from "@/lib/rescisoes/regras";
import { btnPrimario, card, label } from "@/app/(rescisoes)/rescisoes/ui";

type Linha = { tipo: "beneficio" | "desconto"; descricao: string; valor: string };

type Func = { id: string; nome: string; cargo: string | null; obra: string | null; cliente?: string | null };

export default function FormularioExterno({ token }: { token: string }) {
  const [func, setFunc] = useState<Func | null>(null);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<Func[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);

  const [tipo, setTipo] = useState<TipoRescisao>("sem_justa_causa");
  const [aviso, setAviso] = useState<AvisoPrevio>("indenizado");
  const [data, setData] = useState("");
  const [telegrama, setTelegrama] = useState<File | null>(null);
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [horas, setHoras] = useState<Record<string, string>>({});
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [devolucao, setDevolucao] = useState<Record<string, boolean>>({});
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ funcionario: string; pagamento: string; email: string; abandonoEm: string | null } | null>(null);

  useEffect(() => {
    if (func || busca.trim().length < 3) return;
    const t = setTimeout(async () => {
      setBuscando(true);
      setErroBusca(null);
      try {
        const res = await fetch(`/api/publico/rescisao/funcionarios?t=${encodeURIComponent(token)}&q=${encodeURIComponent(busca.trim())}`);
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "Erro na busca.");
        setResultados(j.resultados ?? []);
      } catch (e) {
        setErroBusca(e instanceof Error ? e.message : String(e));
        setResultados([]);
      } finally {
        setBuscando(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [busca, func, token]);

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
    if (abandono && !telegrama) return setErro("Anexe o comprovante do telegrama enviado.");
    if (tipo === "justa_causa" && !motivo.trim()) return setErro("Na justa causa, descreva o motivo.");
    if (nome.trim().length < 3) return setErro("Informe o seu nome.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErro("Informe um e-mail válido para receber a confirmação.");
    setEnviando(true);
    try {
      const dados = {
          token,
          funcionarioId: func.id,
          tipo,
          avisoPrevio: aviso,
          dataDesligamento: abandono ? undefined : data,
          dataTelegrama: abandono ? data : undefined,
          motivo,
          observacoes: obs,
          horas,
          itens: linhas,
          devolucao,
          nome,
          email,
      };
      // No abandono, o comprovante do telegrama vai junto (foto reduzida no navegador).
      const fd = new FormData();
      fd.append("dados", JSON.stringify(dados));
      if (abandono && telegrama) {
        const arq = telegrama.type.startsWith("image/") ? await reduzirImagem(telegrama) : telegrama;
        if (arq.size > 4 * 1024 * 1024) throw new Error("O arquivo do telegrama passou de 4 MB. Envie uma foto ou um PDF menor.");
        fd.append("telegrama", arq);
      }
      const res = await fetch("/api/publico/rescisao", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Erro ao enviar.");
      setFeito({ funcionario: j.funcionario, pagamento: j.pagamento, email: email.trim(), abandonoEm: j.abandonoEm ?? null });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  function novaSolicitacao() {
    setFeito(null);
    setFunc(null);
    setBusca("");
    setData("");
    setTelegrama(null);
    setMotivo("");
    setObs("");
    setHoras({});
    setLinhas([]);
    setDevolucao({});
    setTipo("sem_justa_causa");
    setAviso("indenizado");
  }

  if (feito)
    return (
      <div className={`${card} p-8 text-center space-y-3`}>
        <div className="mx-auto w-11 h-11 rounded-full bg-[#EEF3E2] text-[#4F6B1F] flex items-center justify-center text-xl">✓</div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Solicitação recebida</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {feito.abandonoEm ? (
            <>
              O abandono de emprego de <strong>{feito.funcionario}</strong> foi registrado. O RH da AGOS confirma a partir de {feito.abandonoEm} (30 dias do
              telegrama), se o funcionário não voltar. Se ele voltar antes, avise o RH da AGOS.
            </>
          ) : (
            <>
              A rescisão de <strong>{feito.funcionario}</strong> foi enviada ao RH da AGOS. Pagamento previsto até {feito.pagamento}.
            </>
          )}
        </p>
        <p className="text-sm text-slate-500">
          Mandamos a confirmação para <strong>{feito.email}</strong>. A AGOS cuida das próximas etapas; você não precisa fazer mais nada.
        </p>
        <button onClick={novaSolicitacao} className="text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 pt-2">
          Abrir outra solicitação
        </button>
      </div>
    );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Nova solicitação de rescisão</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Preencha os dados da dispensa; o RH da AGOS cuida do resto (aviso, exame demissional, cálculo, pagamento e assinaturas).
        </p>
      </div>

      <section className={`${card} p-5 space-y-5`}>
        <div>
          <span className={label}>Funcionário</span>
          {func ? (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">{func.nome}</div>
                <div className="text-[13px] text-slate-500">
                  {func.cargo ?? "—"} · {func.obra ?? "—"}
                  {func.cliente ? ` · ${func.cliente}` : ""}
                </div>
              </div>
              <button onClick={() => setFunc(null)} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                Trocar
              </button>
            </div>
          ) : (
            <div className="relative">
              <input
                autoFocus
                className="input"
                placeholder="Digite pelo menos 3 letras do nome…"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              {busca.trim().length >= 3 && (
                <div className="absolute z-10 left-0 right-0 mt-1 max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
                  {buscando && <div className="px-3 py-2 text-[13px] text-slate-400">Buscando…</div>}
                  {!buscando && erroBusca && <div className="px-3 py-2 text-[13px] text-[#9B2C2C]">{erroBusca}</div>}
                  {!buscando && !erroBusca && resultados.length === 0 && (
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
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{r.nome}</div>
                      <div className="text-[12px] text-slate-500">
                        {r.cargo ?? "—"} · {r.obra ?? "—"}
                        {r.cliente ? ` · ${r.cliente}` : ""}
                      </div>
                    </button>
                  ))}
                  {!buscando && resultados.length === 8 && (
                    <div className="px-3 py-2 text-[12px] text-slate-400 border-t border-slate-100 dark:border-slate-800">
                      Mostrando os 8 primeiros. Digite mais do nome para achar.
                    </div>
                  )}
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

        {tipo === "abandono" && (
          <div>
            <span className={label}>Comprovante do telegrama (obrigatório)</span>
            <label className="flex flex-col items-center justify-center gap-1 p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 text-center">
              <span className="text-sm text-slate-700 dark:text-slate-200">{telegrama ? telegrama.name : "Escolher arquivo"}</span>
              <span className="text-[12px] text-slate-400">Comprovante de envio do telegrama. PDF ou foto, até 4 MB.</span>
              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setTelegrama(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        )}

        <div>
          <label className={label} htmlFor="motivo">
            Motivo{tipo === "justa_causa" ? " (obrigatório)" : ""}
          </label>
          <textarea
            id="motivo"
            rows={tipo === "justa_causa" ? 3 : 2}
            className="input"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={tipo === "justa_causa" ? "Ex.: faltas reiteradas sem justificativa, após advertências em 05/11 e 19/11" : "Ex.: fim da etapa de estrutura"}
          />
        </div>

      </section>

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
                <button
                  onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Remover"
                >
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
            Observações para o RH (opcional)
          </label>
          <textarea id="obs" rows={3} className="input" value={obs} onChange={(e) => setObs(e.target.value)} />
        </div>
      </section>

      <section className={`${card} p-5 space-y-4`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Seus dados</h2>
          <p className="text-[13px] text-slate-500">Para o RH saber quem pediu e para você receber a confirmação por e-mail.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label} htmlFor="nome">
              Seu nome
            </label>
            <input id="nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
          </div>
          <div>
            <label className={label} htmlFor="email">
              Seu e-mail
            </label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
        </div>
      </section>

      {erro && <div className="rounded-lg bg-[#FBE9E9] text-[#9B2C2C] px-4 py-3 text-sm">{erro}</div>}

      <div className="flex justify-end">
        <button onClick={enviar} disabled={enviando} className={btnPrimario}>
          {enviando ? "Enviando…" : "Enviar solicitação"}
        </button>
      </div>
    </div>
  );
}
