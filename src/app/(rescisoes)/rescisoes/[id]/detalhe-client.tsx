"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ALTERACAO_CATEGORIAS,
  AVISO_LABEL,
  DEVOLUCAO_ITENS,
  DOC_LABEL,
  DOC_REGRAS,
  ETAPAS,
  HORAS_CAMPOS,
  alertaPrazo,
  estaPago,
  podeZerar,
  docAplica,
  exigidosParaAvancar,
  podeExcluir,
  asoDispensado,
  fmtData,
  fmtDataHora,
  fmtHoras,
  fmtMoeda,
  nomeDocInicial,
  passos,
  temSeguro,
  tipoInfo,
  type DocTipo,
  type DocumentoRow,
  type EventoRow,
  type RescisaoRow,
  fmtPagamento,
  quemAgora,
  dataAbandono,
  diasAte,
} from "@/lib/rescisoes/regras";
import { enviarArquivo } from "@/lib/rescisoes/upload-client";
import { baixarAvisoPdf, nomeDocGerado, type Empregador } from "@/lib/rescisoes/aviso-pdf";
import { btnPrimario, btnSecundario, card, label, pill } from "../ui";

type Props = {
  r: RescisaoRow;
  docs: DocumentoRow[];
  eventos: EventoRow[];
  papel: "rh" | "obra";
  userId: string;
  acoes: string[];
  empregador: Empregador;
};

// Ordem da lista de documentos do detalhe.
const LISTA: DocTipo[] = [
  "aviso",
  "trct",
  "comprovante_pagamento",
  "docs_assinados",
  "aso",
  "extrato_fgts",
  "seguro_desemprego",
  "anexo",
];
const QUEM_ANEXA: Record<DocTipo, "rh" | "obra"> = {
  aviso: "obra",
  aso: "obra",
  trct: "rh",
  extrato_fgts: "rh",
  recibo_ferias: "rh",
  comprovante_pagamento: "rh",
  docs_assinados: "obra",
  seguro_desemprego: "rh",
  anexo: "obra",
};

function kb(n: number | null) {
  if (!n) return "";
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export default function DetalheClient({ r, docs, eventos, papel, userId, acoes, empregador }: Props) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "devolver" | "pedir_alteracao" | "cancelar" | "reenviar" | "excluir" | "funcionario_retornou">(null);
  const [msg, setMsg] = useState("");
  const [categoria, setCategoria] = useState(ALTERACAO_CATEGORIAS[0]);
  const [comentario, setComentario] = useState("");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());

  const etapa = ETAPAS[r.etapa];
  const quem = quemAgora(r);
  const abandonoLiberado = r.etapa === "aguardando_abandono" && !!r.data_telegrama && diasAte(dataAbandono(r.data_telegrama)) <= 0;
  const info = tipoInfo(r.tipo);
  const ativos = docs.filter((d) => d.ativo);
  const temDoc = (t: DocTipo) => ativos.some((d) => d.tipo === t);
  const pago = estaPago(r.etapa, temDoc("comprovante_pagamento"), r.zerada);
  const prazo = alertaPrazo(r, temDoc("comprovante_pagamento"));
  const encerrada = r.etapa === "concluida" || r.etapa === "cancelada";

  async function chamar(acao: string, extra?: { mensagem?: string; categoria?: string }) {
    setErro(null);
    setOcupado(acao);
    try {
      const res = await fetch(`/api/rescisoes/${r.id}/acao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, ...extra }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Erro.");
      setModal(null);
      setMsg("");
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  async function excluir() {
    setErro(null);
    setOcupado("excluir");
    try {
      const res = await fetch(`/api/rescisoes/${r.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo: msg }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Erro ao excluir.");
      router.push("/rescisoes");
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setOcupado(null);
    }
  }

  async function anexar(tipo: DocTipo, files: FileList | null) {
    if (!files?.length) return;
    setErro(null);
    setOcupado(`up:${tipo}`);
    try {
      for (const f of Array.from(files)) await enviarArquivo(r.id, tipo, f);
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  async function remover(d: DocumentoRow) {
    if (!confirm(`Remover o arquivo ${d.nome_arquivo}?`)) return;
    setOcupado(`rm:${d.id}`);
    const res = await fetch(`/api/rescisoes/${r.id}/documentos/${d.id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) setErro(j.error ?? "Erro ao remover.");
    setOcupado(null);
    router.refresh();
  }

  async function comentar() {
    if (!comentario.trim()) return;
    setOcupado("comentario");
    await fetch(`/api/rescisoes/${r.id}/comentario`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagem: comentario }),
    });
    setComentario("");
    setOcupado(null);
    router.refresh();
  }

  // Quem pode anexar este tipo agora.
  function podeAnexar(t: DocTipo): boolean {
    if (encerrada) return false;
    if (!docAplica(t, r.tipo) && t !== "anexo") return false;
    if (papel === "rh") return true;
    return QUEM_ANEXA[t] === "obra";
  }

  const semAso = asoDispensado(r.func_admissao, r.data_desligamento);
  const exigidos = exigidosParaAvancar(r.etapa, r.tipo, semAso);
  // Opcional nesta rescisão: não conta no "x de y" nem fica pendente.
  const opcional = (t: DocTipo) => (t === "aso" && semAso) || (t === "comprovante_pagamento" && r.zerada);
  const zeravel = papel === "rh" && podeZerar(r.etapa) && !pago;
  const faltam = exigidos.filter((t) => !temDoc(t));
  const ultimoPedido = eventos.find((e) => e.acao === "pediu alteração");
  const versaoTrct = ativos.find((d) => d.tipo === "trct")?.versao ?? 0;

  // ---------- painel "o que fazer agora" ----------
  function painel() {
    const minha = quem === papel || (papel === "rh" && quem === "obra");
    const botao = (acao: string, rotulo: string, primario = true) =>
      acoes.includes(acao) ? (
        <button
          key={acao}
          disabled={
            !!ocupado ||
            (exigidos.length > 0 && faltam.length > 0 && !["devolver", "cancelar", "pedir_alteracao", "funcionario_retornou"].includes(acao)) ||
            (acao === "confirmar_abandono" && !abandonoLiberado)
          }
          onClick={() =>
            ["devolver", "pedir_alteracao", "cancelar", "reenviar", "funcionario_retornou"].includes(acao) ? setModal(acao as typeof modal) : chamar(acao)
          }
          className={primario ? btnPrimario : btnSecundario}
        >
          {ocupado === acao ? "Enviando…" : rotulo}
        </button>
      ) : null;

    let titulo = "";
    let texto: React.ReactNode = "";
    let botoes: React.ReactNode[] = [];

    switch (r.etapa) {
      case "aguardando_abandono": {
        const libera = r.data_telegrama ? dataAbandono(r.data_telegrama) : null;
        const dias = libera ? diasAte(libera) : null;
        titulo = abandonoLiberado ? "Passaram os 30 dias: confirmar o abandono" : "Aguardando 30 dias do telegrama";
        texto = (
          <>
            Telegrama enviado em {fmtData(r.data_telegrama)}.{" "}
            {abandonoLiberado
              ? "O funcionário não voltou no prazo. Ao confirmar, a dispensa é registrada com a data de hoje e o prazo de pagamento (D+10) começa a contar."
              : `O abandono pode ser confirmado a partir de ${fmtData(libera)}${dias !== null ? ` (faltam ${dias} dia${dias === 1 ? "" : "s"})` : ""}.`}{" "}
            Se o funcionário voltar antes, clique em “Funcionário voltou”.
          </>
        );
        botoes = [botao("funcionario_retornou", "Funcionário voltou", false)];
        botoes.push(
          <Link key="ed" href={`/rescisoes/${r.id}/editar`} className={btnSecundario}>
            Editar solicitação
          </Link>
        );
        botoes.push(botao("confirmar_abandono", "Confirmar abandono"));
        break;
      }
      case "analise_rh":
        titulo = papel === "rh" ? "Analise a solicitação" : "Aguardando análise do RH";
        texto =
          papel === "rh"
            ? "Confira os dados e lançamentos. Ao aprovar, a obra recebe o aviso para colher a assinatura."
            : "O RH vai conferir a solicitação. Enquanto isso, você ainda pode editá-la.";
        botoes = [botao("devolver", "Devolver com pendência", false), botao("aprovar", "Aprovar e liberar aviso")];
        if (papel === "obra")
          botoes.push(
            <Link key="ed" href={`/rescisoes/${r.id}/editar`} className={btnSecundario}>
              Editar solicitação
            </Link>
          );
        break;
      case "pendencia_obra":
        titulo = "O RH devolveu com pendência";
        texto = <span className="whitespace-pre-wrap">{r.pendencia}</span>;
        botoes = [
          <Link key="ed" href={`/rescisoes/${r.id}/editar`} className={btnSecundario}>
            Editar solicitação
          </Link>,
          botao("reenviar", "Corrigido, reenviar"),
        ];
        break;
      case "documentos_obra":
        titulo = papel === "obra" ? `Colher assinatura e enviar o ${nomeDocInicial(r.tipo).toLowerCase()}` : `Com a obra: ${nomeDocInicial(r.tipo).toLowerCase()} assinado`;
        texto =
          (info.gerado
            ? "Confira os dados, baixe o documento gerado, colha a assinatura do funcionário e anexe abaixo."
            : `Anexe abaixo o ${nomeDocInicial(r.tipo).toLowerCase()} assinado.`) +
          (semAso
            ? " ASO demissional dispensado: menos de 3 meses de casa."
            : " O ASO pode ser anexado quando sair da clínica; ele só é cobrado no fim.");
        botoes.push(
          <Link key="ed" href={`/rescisoes/${r.id}/editar`} className={btnSecundario}>
            Editar solicitação
          </Link>
        );
        if (info.gerado)
          botoes.push(
            <button key="aviso" onClick={() => baixarAvisoPdf(r, empregador)} className={btnSecundario}>
              Baixar {nomeDocGerado(r)} (PDF)
            </button>
          );
        botoes.push(botao("enviar_documentos", "Enviar ao RH"));
        break;
      case "calculo_rh":
      case "ajuste_rh":
        titulo = r.etapa === "ajuste_rh" ? "A obra pediu alteração" : papel === "rh" ? "Calcular a rescisão" : "O RH está calculando a rescisão";
        texto =
          r.etapa === "ajuste_rh" && ultimoPedido ? (
            <span className="whitespace-pre-wrap">
              {ultimoPedido.user_nome}: “{ultimoPedido.mensagem}”{"\n"}Anexe a nova versão do TRCT e envie de novo para conferência.
            </span>
          ) : papel === "rh" ? (
            "Anexe o TRCT e envie para a obra conferir. ASO e extrato do FGTS só são cobrados na última etapa."
          ) : (
            "Quando o TRCT estiver pronto, ele volta para você conferir."
          );
        botoes = [
          r.etapa === "calculo_rh" ? botao("devolver", "Devolver com pendência", false) : null,
          botao("enviar_conferencia", r.etapa === "ajuste_rh" ? `Enviar versão ${versaoTrct} para conferência` : "Enviar para conferência da obra"),
        ];
        break;
      case "conferencia_obra":
        titulo = "Confira a rescisão";
        texto = `Abra o TRCT (versão ${versaoTrct}) e confira com os lançamentos informados. Prazo: ${fmtDataHora(r.prazo_conferencia)}.${r.zerada ? "" : ` O pagamento deve sair até ${fmtPagamento(r.prazo_pagamento)}.`}`;
        botoes = [botao("pedir_alteracao", "Pedir alteração", false), botao("aprovar_conferencia", "Aprovar rescisão")];
        break;
      case "pagamento":
        titulo = pago ? "Rescisão paga" : papel === "rh" ? "Pagar e anexar o comprovante" : "Aguardando pagamento";
        texto = pago
          ? papel === "rh"
            ? "O comprovante já está anexado. Envie para a coleta da assinatura do funcionário."
            : "O pagamento foi feito. O RH vai liberar os documentos para assinatura."
          : `Pagar até ${fmtPagamento(r.prazo_pagamento)}.`;
        botoes = [botao("confirmar_pagamento", pago ? "Seguir para assinatura" : "Confirmar pagamento")];
        break;
      case "assinatura_final":
        titulo = "Colher assinatura nos documentos da rescisão";
        texto = `Imprima o TRCT e os demais documentos, colha a assinatura do funcionário e anexe abaixo.${r.zerada ? ` A rescisão ficou zerada, mas a assinatura continua obrigatória, até ${fmtPagamento(r.prazo_pagamento, false)}.` : ""}`;
        botoes = [botao("enviar_assinados", "Enviar documentos assinados")];
        break;
      case "finalizacao_rh":
        titulo = "Documentos finais e conclusão";
        texto = `Confira se estão anexados ${[semAso ? null : "o ASO demissional", "o extrato do FGTS", temSeguro(r.tipo) ? "as guias do seguro-desemprego" : null]
          .filter(Boolean)
          .join(", ")
          .replace(/, ([^,]*)$/, " e $1")} e conclua.`;
        botoes = [botao("concluir", "Concluir rescisão")];
        break;
      case "concluida":
        titulo = "Rescisão concluída";
        texto = `Concluída em ${fmtDataHora(r.concluida_em)}.`;
        break;
      case "cancelada":
        titulo = "Rescisão cancelada";
        texto = eventos.find((e) => e.acao === "cancelou a rescisão")?.mensagem ?? "";
        break;
    }
    if (zeravel && !r.zerada)
      botoes.unshift(
        <button
          key="zerar"
          disabled={!!ocupado || !temDoc("trct")}
          title={temDoc("trct") ? "O TRCT deu zero: não haverá pagamento" : "Anexe o TRCT antes"}
          onClick={() => {
            if (
              confirm(
                r.etapa === "pagamento"
                  ? "Confirma que esta rescisão não tem valor a pagar? Ela vai direto para a assinatura do funcionário, sem comprovante."
                  : "Confirma que esta rescisão não tem valor a pagar? Depois da aprovação da obra ela pula o pagamento."
              )
            )
              chamar("marcar_zerada");
          }}
          className={btnSecundario}
        >
          {ocupado === "marcar_zerada" ? "Salvando…" : "Rescisão zerada"}
        </button>
      );
    botoes = botoes.filter(Boolean);

    return (
      <div className={`${card} p-5 ${minha && !encerrada ? "border-slate-900 dark:border-slate-300" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-[12px] text-slate-500 mb-1">
              {quem ? (quem === papel ? "Com você" : quem === "rh" ? "Com o RH" : "Com a obra") : "Encerrada"}
            </div>
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{texto}</p>
            {r.zerada && podeZerar(r.etapa) && (
              <p className="text-[13px] text-slate-600 dark:text-slate-300 mt-2">
                <b>Rescisão zerada:</b> não há valor a pagar. Depois da aprovação da obra, segue direto para a assinatura.
                {zeravel && (
                  <button onClick={() => chamar("desmarcar_zerada")} disabled={!!ocupado} className="ml-2 underline underline-offset-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                    Desmarcar
                  </button>
                )}
              </p>
            )}
            {faltam.length > 0 && !encerrada && (
              <p className="text-[13px] text-[#8A4B0F] dark:text-[#f0b464] mt-2">
                Falta anexar: {faltam.map((t) => (t === "aviso" ? nomeDocInicial(r.tipo) : DOC_LABEL[t])).join(", ")}.
              </p>
            )}
          </div>
          {botoes.length > 0 && <div className="flex flex-wrap gap-2">{botoes}</div>}
        </div>
      </div>
    );
  }

  const steps = passos(r.tipo, r.zerada);
  const ordemAtual = r.etapa === "concluida" ? 99 : etapa.ordem;

  const historico = eventos;
  const cor = (p: EventoRow["papel"]) => (p === "rh" ? "#4C7BC0" : p === "obra" ? "#E8A33D" : "#8BAB3E");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/rescisoes" className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
          ← Rescisões
        </Link>
        <div className="flex flex-wrap items-center gap-3 mt-2">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{r.func_nome}</h1>
          {quem && (
            <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill[quem]}`}>{quem === "rh" ? "Com o RH" : "Com a obra"}</span>
          )}
          {r.origem === "link" && (
            <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill.neutro}`}>Link externo</span>
          )}
          {pago && <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold tracking-wide ${pill.ok}`}>PAGO</span>}
          {r.zerada && r.etapa !== "cancelada" && <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold tracking-wide ${pill.neutro}`}>ZERADA</span>}
          {prazo.nivel === "risco" && <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill.risco}`}>{prazo.texto}</span>}
          {r.etapa === "concluida" && <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill.ok}`}>Concluída</span>}
          {r.etapa === "cancelada" && <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${pill.neutro}`}>Cancelada</span>}
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Mat. {r.func_codigo ?? "—"} · {r.func_cargo ?? "—"} · {r.func_obra ?? "—"} · Admitido em {fmtData(r.func_admissao)}
        </p>
        {r.origem === "link" && (
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
            Aberta pelo link externo por {r.solicitante_nome ?? "—"} ({r.solicitante_email ?? "sem e-mail"}). Não há usuário de obra: todas as etapas ficam com o RH.
          </p>
        )}
      </div>

      {r.etapa !== "cancelada" && (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((s) => {
            const feito = s.ordem < ordemAtual;
            const atual = s.ordem === ordemAtual;
            return (
              <div key={s.label}>
                <div className={`h-1 rounded-full ${feito ? "bg-[#8BAB3E]" : atual ? "bg-slate-900 dark:bg-slate-100" : "bg-slate-200 dark:bg-slate-800"}`} />
                <div className={`mt-1.5 text-[11.5px] leading-tight ${atual ? "font-semibold text-slate-900 dark:text-slate-100" : feito ? "text-slate-600 dark:text-slate-300" : "text-slate-400"}`}>{s.label}</div>
              </div>
            );
          })}
        </div>
      )}

      {painel()}
      {erro && <div className="rounded-lg bg-[#FBE9E9] text-[#9B2C2C] px-4 py-3 text-sm">{erro}</div>}

      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-6">
          {/* Documentos */}
          <section className={card}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Documentos</h2>
              <span className="text-[12px] text-slate-500">
                {LISTA.filter((t) => t in DOC_REGRAS && docAplica(t, r.tipo) && temDoc(t)).length} de{" "}
                {LISTA.filter((t) => t in DOC_REGRAS && docAplica(t, r.tipo) && (!opcional(t) || temDoc(t))).length} concluídos
              </span>
            </div>
            <ul>
              {LISTA.map((t) => {
                const aplica = docAplica(t, r.tipo);
                const versoes = docs.filter((d) => d.tipo === t);
                const vigentes = versoes.filter((d) => d.ativo);
                const antigas = versoes.filter((d) => !d.ativo);
                if (t === "anexo" && !versoes.length && encerrada) return null;
                const regra = t in DOC_REGRAS ? DOC_REGRAS[t as keyof typeof DOC_REGRAS] : null;
                const pendente = !vigentes.length && regra && aplica && !opcional(t) && etapa.ordem >= regra.ordem && !encerrada;
                const nome = t === "aviso" ? (info.docInicial ?? "Aviso") : DOC_LABEL[t];
                const status = !aplica ? "na" : vigentes.length ? "ok" : opcional(t) ? "na" : pendente ? "pe" : "fut";
                return (
                  <li key={t} className="px-5 py-3.5 border-b last:border-0 border-slate-100 dark:border-slate-800">
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-[12px] font-semibold ${
                          status === "ok" ? pill.ok : status === "pe" ? pill.obra : status === "na" ? "border border-dashed border-slate-300 text-slate-300" : pill.neutro
                        }`}
                      >
                        {status === "ok" ? "✓" : status === "pe" ? "!" : status === "na" ? "–" : ""}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className={`text-sm font-medium ${aplica ? "text-slate-900 dark:text-slate-100" : "text-slate-400 line-through"}`}>{nome}</div>
                        {!aplica && (
                          <div className="text-[12px] text-slate-400">
                            {t === "seguro_desemprego" ? `${info.label} não dá direito ao seguro. Só sem justa causa.` : "Não se aplica a este tipo."}
                          </div>
                        )}
                        {vigentes.map((d) => (
                          <div key={d.id} className="flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500 mt-0.5">
                            <a href={`/api/rescisoes/${r.id}/documentos/${d.id}`} target="_blank" rel="noreferrer" className="text-slate-700 dark:text-slate-200 underline-offset-2 hover:underline">
                              {d.nome_arquivo}
                            </a>
                            <span>
                              {d.versao > 1 ? `versão ${d.versao} · ` : ""}
                              {kb(d.tamanho)} · {d.enviado_por_nome} · {fmtDataHora(d.criado_em)}
                            </span>
                            {!encerrada && (papel === "rh" || d.enviado_por === userId) && (
                              <button onClick={() => remover(d)} disabled={!!ocupado} className="text-slate-400 hover:text-[#9B2C2C]">
                                remover
                              </button>
                            )}
                          </div>
                        ))}
                        {antigas.length > 0 && (
                          <div className="mt-1">
                            <button
                              onClick={() => setAbertos((s) => new Set(s.has(t) ? [...s].filter((x) => x !== t) : [...s, t]))}
                              className="text-[12px] text-slate-500 hover:text-slate-900"
                            >
                              {abertos.has(t) ? "Ocultar" : "Ver"} {antigas.length} versão{antigas.length > 1 ? "ões" : ""} anterior{antigas.length > 1 ? "es" : ""}
                            </button>
                            {abertos.has(t) &&
                              antigas.map((d) => (
                                <div key={d.id} className="text-[12px] text-slate-400 mt-0.5">
                                  <a href={`/api/rescisoes/${r.id}/documentos/${d.id}`} target="_blank" rel="noreferrer" className="hover:underline">
                                    versão {d.versao} · {d.nome_arquivo}
                                  </a>{" "}
                                  · {d.enviado_por_nome} · {fmtDataHora(d.criado_em)}
                                </div>
                              ))}
                          </div>
                        )}
                        {!vigentes.length && t === "aso" && !semAso && status === "fut" && !encerrada && (
                          <div className="text-[12px] text-slate-400">Anexe quando sair da clínica · obrigatório só para concluir</div>
                        )}
                        {!vigentes.length && aplica && status === "fut" && t !== "anexo" && t !== "aso" && !opcional(t) && (
                          <div className="text-[12px] text-slate-400">Próxima etapa</div>
                        )}
                        {!vigentes.length && t === "comprovante_pagamento" && r.zerada && (
                          <div className="text-[12px] text-slate-400">Não há comprovante: rescisão zerada, sem valor a pagar</div>
                        )}
                        {!vigentes.length && t === "aso" && semAso && (
                          <div className="text-[12px] text-slate-400">
                            Dispensado · admitido em {fmtData(r.func_admissao)}, menos de 3 meses antes do desligamento
                          </div>
                        )}
                        {t === "anexo" && !versoes.length && <div className="text-[12px] text-slate-400">Pedido de demissão, advertências, fotos, etc.</div>}
                      </div>
                      {podeAnexar(t) && (
                        <UploadBotao
                          ocupado={ocupado === `up:${t}`}
                          desabilitado={!!ocupado}
                          rotulo={vigentes.length && !["anexo", "docs_assinados", "seguro_desemprego"].includes(t) ? "Nova versão" : "Anexar"}
                          multiplo={["anexo", "docs_assinados", "seguro_desemprego"].includes(t)}
                          onFiles={(f) => anexar(t, f)}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Lançamentos informados */}
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mb-3">Lançamentos informados pela obra</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
              {HORAS_CAMPOS.map((h) => (
                <div key={h.key}>
                  <div className="text-[12px] text-slate-500">{h.label}</div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{fmtHoras(r.horas[h.key])}</div>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <div className="text-[12px] text-slate-500 mb-1">Benefícios e descontos</div>
              {r.itens.length === 0 ? (
                <div className="text-sm text-slate-400">Nenhum.</div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {r.itens.map((i, k) => (
                    <li key={k} className="flex justify-between py-1.5 text-sm">
                      <span>
                        <span className={i.tipo === "desconto" ? "text-[#9B2C2C] dark:text-[#f09a9a]" : "text-[#4F6B1F] dark:text-[#b5cf7a]"}>
                          {i.tipo === "desconto" ? "Desconto" : "Benefício"}
                        </span>{" "}
                        · {i.descricao}
                      </span>
                      <span className="font-medium">{fmtMoeda(i.valor)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {Object.values(r.devolucao).some(Boolean) && (
              <div className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                <span className="text-[12px] text-slate-500">Itens devolvidos: </span>
                {DEVOLUCAO_ITENS.filter((d) => r.devolucao[d.key]).map((d) => d.label).join(", ")}
              </div>
            )}
            {r.observacoes && (
              <div className="mt-4">
                <div className="text-[12px] text-slate-500 mb-1">Observações para o RH</div>
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{r.observacoes}</p>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mb-3">Dados do desligamento</h2>
            <dl className="space-y-2 text-sm">
              {[
                ["Tipo", info.label],
                ["Aviso prévio", AVISO_LABEL[r.aviso_previo]],
                ...(r.tipo === "abandono" ? [["Telegrama enviado em", fmtData(r.data_telegrama)]] : []),
                [
                  "Data da dispensa",
                  r.etapa === "aguardando_abandono" ? `prevista para ${fmtData(r.data_desligamento)} (30 dias do telegrama)` : fmtData(r.data_desligamento),
                ],
                [r.zerada ? "Assinar até" : "Pagamento previsto", r.etapa === "aguardando_abandono" ? "começa a contar quando o abandono for confirmado" : fmtPagamento(r.prazo_pagamento)],
                ["Motivo", r.motivo ?? "—"],
                ["Cliente", r.func_cliente ?? "—"],
                ["Solicitado por", r.solicitante_nome ?? "—"],
                ["Responsável RH", r.responsavel_rh_nome ?? "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right text-slate-900 dark:text-slate-100">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
              {papel === "rh" && acoes.includes("cancelar") && (
                <button onClick={() => setModal("cancelar")} className="text-[13px] text-slate-500 hover:text-[#9B2C2C]">
                  Cancelar rescisão
                </button>
              )}
              {podeExcluir(r.etapa, papel) && (
                <button onClick={() => setModal("excluir")} className="text-[13px] text-slate-500 hover:text-[#9B2C2C]">
                  Excluir solicitação
                </button>
              )}
            </div>
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mb-3">Histórico</h2>
            <div className="flex gap-2 mb-4">
              <input className="input" placeholder="Escrever um comentário…" value={comentario} onChange={(e) => setComentario(e.target.value)} onKeyDown={(e) => e.key === "Enter" && comentar()} />
              <button onClick={comentar} disabled={!comentario.trim() || !!ocupado} className={btnSecundario}>
                Enviar
              </button>
            </div>
            <ol className="space-y-3">
              {historico.map((h) => (
                <li key={h.id} className="flex gap-3">
                  <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: cor(h.papel) }} />
                  <div className="min-w-0">
                    <div className="text-[13px] text-slate-700 dark:text-slate-200">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{h.user_nome}</span> {h.acao}
                    </div>
                    {h.mensagem && <div className="text-[13px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2 mt-1 whitespace-pre-wrap">{h.mensagem}</div>}
                    <div className="text-[11.5px] text-slate-400 mt-0.5">{fmtDataHora(h.criado_em)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-40 bg-black/30 flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <div className={`${card} w-full max-w-lg p-6 space-y-4`} onClick={(e) => e.stopPropagation()}>
            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-slate-100">
              {modal === "devolver" && "Devolver à obra com pendência"}
              {modal === "pedir_alteracao" && "Pedir alteração ao RH"}
              {modal === "cancelar" && "Cancelar rescisão"}
              {modal === "reenviar" && "Reenviar ao RH"}
              {modal === "excluir" && "Excluir solicitação"}
              {modal === "funcionario_retornou" && "O funcionário voltou ao trabalho"}
            </h3>
            {modal === "excluir" && (
              <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
                Use quando a obra desistiu da dispensa de <b>{r.func_nome}</b>. A solicitação, o histórico e os arquivos anexados
                serão apagados de vez, sem como desfazer. {papel === "obra" ? "O RH recebe um aviso por e-mail." : "Quem solicitou recebe um aviso por e-mail."}
              </p>
            )}
            {modal === "pedir_alteracao" && (
              <div>
                <span className={label}>O que precisa mudar</span>
                <div className="flex flex-wrap gap-1.5">
                  {ALTERACAO_CATEGORIAS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setCategoria(c)}
                      className={`px-3 py-1 rounded-full text-[13px] border ${categoria === c ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className={label} htmlFor="msg">
                {modal === "reenviar"
                  ? "Resposta para o RH (opcional)"
                  : modal === "excluir"
                    ? "Motivo (opcional)"
                    : modal === "cancelar"
                      ? "Motivo do cancelamento"
                      : modal === "funcionario_retornou"
                        ? "Quando ele voltou e o que foi combinado"
                        : "Descreva"}
              </label>
              <textarea id="msg" autoFocus rows={4} className="input" value={msg} onChange={(e) => setMsg(e.target.value)} />
            </div>
            {erro && <div className="rounded-lg bg-[#FBE9E9] text-[#9B2C2C] px-3 py-2 text-sm">{erro}</div>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setModal(null)} className={btnSecundario}>
                Voltar
              </button>
              <button
                disabled={!!ocupado || (modal !== "reenviar" && modal !== "excluir" && !msg.trim())}
                onClick={() =>
                  modal === "excluir" ? excluir() : chamar(modal, { mensagem: msg, categoria: modal === "pedir_alteracao" ? categoria : undefined })
                }
                className={modal === "excluir" ? "inline-flex items-center justify-center gap-2 rounded-lg bg-[#9B2C2C] hover:bg-[#7f2222] text-white px-4 py-2 text-sm font-medium transition disabled:opacity-50" : btnPrimario}
              >
                {ocupado ? "Enviando…" : modal === "excluir" ? "Excluir de vez" : modal === "devolver" ? "Devolver para a obra" : modal === "pedir_alteracao" ? "Devolver para o RH" : modal === "cancelar" ? "Cancelar rescisão" : modal === "funcionario_retornou" ? "Encerrar o abandono" : "Reenviar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function UploadBotao({
  rotulo,
  multiplo,
  ocupado,
  desabilitado,
  onFiles,
}: {
  rotulo: string;
  multiplo: boolean;
  ocupado: boolean;
  desabilitado: boolean;
  onFiles: (f: FileList | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => ref.current?.click()} disabled={desabilitado} className="shrink-0 text-[13px] font-medium px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">
        {ocupado ? "Enviando…" : rotulo}
      </button>
      <input
        ref={ref}
        type="file"
        accept="application/pdf,image/*"
        multiple={multiplo}
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}
