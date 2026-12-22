import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessaoRescisao } from "./sessao";
import {
  calcPrazoConferencia,
  exigidosParaAvancar,
  fmtDataHora,
  fmtPagamento,
  quemAgora,
  calcPrazoPagamento,
  dataAbandono,
  fmtData,
  hojeBrasilia,
  isoData,
  asoDispensado,
  etapaInicial,
  podeZerar,
  DOC_LABEL,
  type DocTipo,
  type Etapa,
  type RescisaoRow,
} from "./regras";
import { emailMudancaEtapa, enviarEmail } from "./email";

export async function registrarEvento(
  supabase: SupabaseClient,
  s: SessaoRescisao,
  rescisaoId: string,
  acao: string,
  mensagem?: string | null
) {
  await supabase.from("rescisao_eventos").insert({
    rescisao_id: rescisaoId,
    user_id: s.userId,
    user_nome: s.nome,
    papel: s.papel,
    acao,
    mensagem: mensagem?.trim() || null,
  });
}

export async function emailsRh(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase
    .from("rescisao_config")
    .select("emails_rh")
    .eq("id", 1)
    .maybeSingle();
  return (data?.emails_rh as string[] | null) ?? [];
}

/** Avisa na hora quem passa a ter a pendência. */
export async function notificarEtapa(
  supabase: SupabaseClient,
  r: RescisaoRow,
  novaEtapa: Etapa,
  titulo: string,
  texto: string,
  mensagem?: string | null
) {
  const quem = quemAgora({ etapa: novaEtapa, origem: r.origem });
  let para: string[] = [];
  if (quem === "obra") para = r.solicitante_email ? [r.solicitante_email] : [];
  else if (quem === "rh") para = await emailsRh(supabase);
  else if (r.origem === "link") para = await emailsRh(supabase);
  else para = [...(r.solicitante_email ? [r.solicitante_email] : []), ...(await emailsRh(supabase))];
  const { assunto, html } = emailMudancaEtapa({
    id: r.id,
    funcionario: r.func_nome,
    obra: r.func_obra,
    titulo,
    texto,
    mensagem,
  });
  await enviarEmail(para, assunto, html);
}

type Transicao = {
  de: Etapa[];
  para: Etapa;
  papel: "rh" | "obra";
  evento: string;
  titulo: string;
  texto: string;
  exigeMensagem?: boolean;
  /** Avisa por e-mail na hora. O resto entra só no resumo diário das 8h. */
  avisar?: boolean;
};

export const TRANSICOES: Record<string, Transicao> = {
  aprovar: {
    de: ["analise_rh"],
    para: "documentos_obra",
    papel: "rh",
    evento: "aprovou a solicitação",
    titulo: "Solicitação aprovada pelo RH",
    texto: "Baixe o aviso no sistema, colha a assinatura e envie o aviso assinado junto com o ASO demissional.",
  },
  devolver: {
    de: ["analise_rh", "documentos_obra", "calculo_rh"],
    para: "pendencia_obra",
    papel: "rh",
    evento: "devolveu com pendência",
    titulo: "O RH devolveu a solicitação",
    texto: "Há uma pendência na solicitação. Corrija e reenvie para o RH.",
    exigeMensagem: true,
    avisar: true,
  },
  reenviar: {
    de: ["pendencia_obra"],
    para: "analise_rh",
    papel: "obra",
    evento: "reenviou a solicitação",
    titulo: "Solicitação reenviada pela obra",
    texto: "A obra respondeu à pendência. A solicitação voltou para análise.",
  },
  enviar_documentos: {
    de: ["documentos_obra"],
    para: "calculo_rh",
    papel: "obra",
    evento: "enviou o aviso assinado",
    titulo: "Aviso assinado recebido",
    texto: "A obra enviou o aviso assinado. A rescisão pode ser calculada.",
  },
  enviar_conferencia: {
    de: ["calculo_rh", "ajuste_rh"],
    para: "conferencia_obra",
    papel: "rh",
    evento: "enviou a rescisão para conferência",
    titulo: "Rescisão pronta para conferir",
    texto: "O RH anexou o TRCT. Confira os valores e aprove ou peça alteração em até 2 dias úteis.",
    avisar: true,
  },
  aprovar_conferencia: {
    de: ["conferencia_obra"],
    para: "pagamento",
    papel: "obra",
    evento: "aprovou a rescisão",
    titulo: "Rescisão aprovada pela obra",
    texto: "A obra conferiu e aprovou. A rescisão segue para pagamento.",
  },
  pedir_alteracao: {
    de: ["conferencia_obra"],
    para: "ajuste_rh",
    papel: "obra",
    evento: "pediu alteração",
    titulo: "A obra pediu alteração na rescisão",
    texto: "Ajuste a rescisão e envie uma nova versão do TRCT para conferência.",
    exigeMensagem: true,
    avisar: true,
  },
  confirmar_pagamento: {
    de: ["pagamento"],
    para: "assinatura_final",
    papel: "rh",
    evento: "anexou o comprovante de pagamento",
    titulo: "Rescisão paga",
    texto: "O pagamento foi feito. Colha a assinatura do funcionário nos documentos da rescisão e envie pelo sistema.",
  },
  enviar_assinados: {
    de: ["assinatura_final"],
    para: "finalizacao_rh",
    papel: "obra",
    evento: "enviou os documentos assinados",
    titulo: "Documentos assinados recebidos",
    texto: "A obra enviou os documentos assinados. Falta conferir ASO, extrato do FGTS (e seguro-desemprego, se houver) e concluir.",
  },
  concluir: {
    de: ["finalizacao_rh"],
    para: "concluida",
    papel: "rh",
    evento: "concluiu a rescisão",
    titulo: "Rescisão concluída",
    texto: "Todos os documentos foram anexados e a rescisão está concluída.",
  },
  confirmar_abandono: {
    de: ["aguardando_abandono"],
    para: "calculo_rh",
    papel: "rh",
    evento: "confirmou o abandono de emprego",
    titulo: "Abandono de emprego confirmado",
    texto: "Passaram os 30 dias do telegrama sem retorno. A dispensa foi registrada e a rescisão segue para o cálculo.",
  },
  funcionario_retornou: {
    de: ["aguardando_abandono"],
    para: "cancelada",
    papel: "obra",
    evento: "informou que o funcionário voltou ao trabalho",
    titulo: "Funcionário voltou ao trabalho",
    texto: "O funcionário retornou antes dos 30 dias. O processo de abandono foi encerrado.",
    exigeMensagem: true,
    avisar: true,
  },
  cancelar: {
    de: [
      "analise_rh",
      "aguardando_abandono",
      "pendencia_obra",
      "documentos_obra",
      "calculo_rh",
      "conferencia_obra",
      "ajuste_rh",
      "pagamento",
    ],
    para: "cancelada",
    papel: "rh",
    evento: "cancelou a rescisão",
    titulo: "Rescisão cancelada",
    texto: "A rescisão foi cancelada pelo RH.",
    exigeMensagem: true,
    avisar: true,
  },
};

/** Ações que cada papel vê na etapa atual. RH pode agir pela obra. */
export function acoesDisponiveis(etapa: Etapa, papel: "rh" | "obra"): string[] {
  return Object.entries(TRANSICOES)
    .filter(([, t]) => t.de.includes(etapa) && (papel === "rh" || t.papel === "obra"))
    .map(([k]) => k);
}

/** Marca ou desmarca a rescisão como zerada (TRCT sem valor a pagar). Se já
 *  estava em "Pagamento", segue direto para a assinatura. */
async function definirZerada(
  supabase: SupabaseClient,
  s: SessaoRescisao,
  id: string,
  zerada: boolean
): Promise<{ ok: true } | { erro: string; status: number }> {
  if (s.papel !== "rh") return { erro: "Esta ação é do RH.", status: 403 };
  const { data: r } = await supabase.from("rescisoes").select("etapa, zerada").eq("id", id).maybeSingle();
  if (!r) return { erro: "Rescisão não encontrada.", status: 404 };
  const etapa = r.etapa as Etapa;
  if (!podeZerar(etapa) || r.zerada === zerada)
    return { erro: "A rescisão não está mais nesta situação. Recarregue a página.", status: 409 };
  if (zerada) {
    const { data: docs } = await supabase
      .from("rescisao_documentos")
      .select("tipo")
      .eq("rescisao_id", id)
      .eq("ativo", true)
      .in("tipo", ["trct", "comprovante_pagamento"]);
    const tem = new Set((docs ?? []).map((d) => d.tipo));
    if (!tem.has("trct")) return { erro: "Anexe o TRCT zerado antes de marcar.", status: 400 };
    if (tem.has("comprovante_pagamento"))
      return { erro: "Esta rescisão tem comprovante de pagamento anexado. Remova-o antes de marcar como zerada.", status: 409 };
  }
  const upd: Record<string, unknown> = { zerada, atualizado_em: new Date().toISOString() };
  if (zerada && etapa === "pagamento") upd.etapa = "assinatura_final";
  const { data: ok, error } = await supabase.from("rescisoes").update(upd).eq("id", id).eq("etapa", etapa).select("id");
  if (error) return { erro: error.message, status: 500 };
  if (!ok?.length) return { erro: "A rescisão mudou de etapa. Recarregue a página.", status: 409 };
  await registrarEvento(supabase, s, id, zerada ? "marcou a rescisão como zerada (sem valor a pagar)" : "desmarcou a rescisão como zerada");
  return { ok: true };
}

/** Desfaz a marcação quando o TRCT muda ou aparece um comprovante. */
export async function desfazerZerada(supabase: SupabaseClient, s: SessaoRescisao, id: string, motivo: string) {
  const { data } = await supabase.from("rescisoes").update({ zerada: false }).eq("id", id).eq("zerada", true).select("id");
  if (data?.length) await registrarEvento(supabase, s, id, `rescisão deixou de ser zerada: ${motivo}`);
}

export async function executarAcao(
  supabase: SupabaseClient,
  s: SessaoRescisao,
  id: string,
  acao: string,
  mensagem: string | null
): Promise<{ ok: true } | { erro: string; status: number }> {
  if (acao === "marcar_zerada" || acao === "desmarcar_zerada")
    return definirZerada(supabase, s, id, acao === "marcar_zerada");
  const t = TRANSICOES[acao];
  if (!t) return { erro: "Ação desconhecida.", status: 400 };
  if (s.papel === "obra" && t.papel !== "obra")
    return { erro: "Esta ação é do RH.", status: 403 };
  if (t.exigeMensagem && !mensagem?.trim())
    return { erro: "Descreva o motivo.", status: 400 };

  const { data: r } = await supabase.from("rescisoes").select("*").eq("id", id).maybeSingle();
  if (!r) return { erro: "Rescisão não encontrada.", status: 404 };
  const resc = r as RescisaoRow;
  if (!t.de.includes(resc.etapa))
    return { erro: "A rescisão não está mais nesta etapa. Recarregue a página.", status: 409 };

  const exigidos = exigidosParaAvancar(
    resc.etapa,
    resc.tipo,
    asoDispensado(resc.func_admissao, resc.data_desligamento)
  );
  // Documentos só são cobrados para avançar; devolver e cancelar nunca travam.
  if (exigidos.length && acao !== "cancelar" && acao !== "devolver") {
    const { data: docs } = await supabase
      .from("rescisao_documentos")
      .select("tipo")
      .eq("rescisao_id", id)
      .eq("ativo", true);
    const tem = new Set((docs ?? []).map((d) => d.tipo as DocTipo));
    const faltam = exigidos.filter((d) => !tem.has(d));
    if (faltam.length)
      return { erro: `Falta anexar: ${faltam.map((d) => DOC_LABEL[d]).join(", ")}.`, status: 400 };
  }

  // Reenvio após pendência: volta para colher o aviso se ainda não foi anexado;
  // senão segue direto para o cálculo.
  let destino = t.para;
  if (acao === "reenviar") {
    destino = etapaInicial(resc.tipo);
    if (destino === "documentos_obra") {
      const { data: av } = await supabase
        .from("rescisao_documentos")
        .select("id")
        .eq("rescisao_id", id)
        .eq("tipo", "aviso")
        .eq("ativo", true)
        .limit(1);
      if (av?.length) destino = "calculo_rh";
    }
  }

  // Zerada: não há o que pagar, vai direto para a assinatura.
  if (acao === "aprovar_conferencia" && resc.zerada) destino = "assinatura_final";

  const upd: Record<string, unknown> = { etapa: destino, atualizado_em: new Date().toISOString() };
  if (acao === "aprovar") {
    upd.responsavel_rh_id = s.userId;
    upd.responsavel_rh_nome = s.nome;
    upd.pendencia = null;
  }
  // Vai ser recalculada: pode passar a ter valor.
  if (acao === "devolver" || acao === "pedir_alteracao") upd.zerada = false;
  if (acao === "devolver") upd.pendencia = mensagem;
  if (acao === "reenviar") upd.pendencia = null;
  let texto = t.texto;
  if (acao === "enviar_conferencia") {
    const prazo = calcPrazoConferencia(resc.prazo_pagamento);
    upd.prazo_conferencia = prazo.toISOString();
    texto = `O RH anexou o TRCT. Confira os valores e aprove ou peça alteração até ${fmtDataHora(prazo.toISOString())}.`;
    if (resc.zerada) texto += " A rescisão ficou zerada: não há valor a pagar. Se discordar, peça alteração.";
    else if (resc.prazo_pagamento)
      texto += ` O pagamento deve sair até ${fmtPagamento(resc.prazo_pagamento)}, por isso o prazo não pode passar disso.`;
  }
  if (acao === "confirmar_abandono") {
    if (!resc.data_telegrama) return { erro: "Informe a data do telegrama antes de confirmar.", status: 400 };
    const hoje = isoData(hojeBrasilia());
    const libera = dataAbandono(resc.data_telegrama);
    if (hoje < libera) return { erro: `O abandono só pode ser confirmado a partir de ${fmtData(libera)} (30 dias do telegrama).`, status: 409 };
    upd.data_desligamento = hoje;
    upd.prazo_pagamento = calcPrazoPagamento(hoje);
    upd.responsavel_rh_id = s.userId;
    upd.responsavel_rh_nome = s.nome;
  }
  if (acao === "aprovar_conferencia" || acao === "pedir_alteracao") upd.prazo_conferencia = null;
  if (acao === "concluir") upd.concluida_em = new Date().toISOString();

  const { error } = await supabase.from("rescisoes").update(upd).eq("id", id).eq("etapa", resc.etapa);
  if (error) return { erro: error.message, status: 500 };

  await registrarEvento(supabase, s, id, t.evento, mensagem);
  if (t.avisar) await notificarEtapa(supabase, resc, destino, t.titulo, texto, mensagem);
  return { ok: true };
}
