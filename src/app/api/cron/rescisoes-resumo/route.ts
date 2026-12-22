import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ETAPAS, alertaPrazo, dataAbandono, diasAte, fmtData, quemAgora, type RescisaoRow } from "@/lib/rescisoes/regras";
import { emailMudancaEtapa, emailResumoDiario, enviarEmail } from "@/lib/rescisoes/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Resumo diário (8h de Brasília): UM e-mail por pessoa com tudo que está
// pendente com ela. Obra = quem abriu a solicitação; RH = e-mails da config.
export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: lista } = await admin
    .from("rescisoes")
    .select("*")
    .not("etapa", "in", "(concluida,cancelada)");
  const { data: comprovantes } = await admin
    .from("rescisao_documentos")
    .select("rescisao_id")
    .eq("tipo", "comprovante_pagamento")
    .eq("ativo", true)
    .in("rescisao_id", (lista ?? []).map((r) => r.id));
  const comComprovante = new Set((comprovantes ?? []).map((d) => d.rescisao_id));
  const { data: cfg } = await admin.from("rescisao_config").select("emails_rh").eq("id", 1).maybeSingle();
  const emailsRh: string[] = cfg?.emails_rh ?? [];

  type Item = Parameters<typeof emailResumoDiario>[0]["itens"][number];
  const porPessoa = new Map<string, { nome: string; itens: Item[] }>();
  const add = (email: string, nome: string, item: Item) => {
    const k = email.toLowerCase();
    if (!porPessoa.has(k)) porPessoa.set(k, { nome, itens: [] });
    porPessoa.get(k)!.itens.push(item);
  };

  // Abandono que completou os 30 dias: avisa quem abriu uma única vez.
  for (const r of (lista ?? []) as (RescisaoRow & { abandono_avisado_em: string | null })[]) {
    if (r.etapa !== "aguardando_abandono" || !r.data_telegrama || r.abandono_avisado_em) continue;
    if (diasAte(dataAbandono(r.data_telegrama)) > 0) continue;
    const para = [...emailsRh, ...(r.origem === "portal" && r.solicitante_email ? [r.solicitante_email] : [])];
    const { assunto, html } = emailMudancaEtapa({
      id: r.id,
      funcionario: r.func_nome,
      obra: r.func_obra,
      titulo: "Passaram os 30 dias do telegrama",
      texto: `O telegrama foi enviado em ${fmtData(r.data_telegrama)} e o funcionário não voltou. O RH já pode confirmar o abandono de emprego. Se ele voltou, avise pelo sistema em "Funcionário voltou".`,
    });
    await enviarEmail(para, assunto, html);
    await admin.from("rescisoes").update({ abandono_avisado_em: new Date().toISOString() }).eq("id", r.id);
  }

  for (const r of (lista ?? []) as RescisaoRow[]) {
    const etapa = ETAPAS[r.etapa];
    const a = alertaPrazo(r, comComprovante.has(r.id));
    // Abandono ainda contando os 30 dias: não há o que fazer, fica fora do resumo.
    if (r.etapa === "aguardando_abandono" && a.nivel !== "risco") continue;
    const item: Item = {
      id: r.id,
      funcionario: r.func_nome,
      obra: r.func_obra,
      etapa: etapa.label,
      prazo: a.texto,
      atrasado: a.nivel === "risco",
    };
    // Link externo (Geosonda): quem abriu não acompanha; tudo fica com o RH.
    const quem = quemAgora(r);
    if (quem === "obra" && r.solicitante_email) add(r.solicitante_email, r.solicitante_nome ?? "", item);
    if (quem === "rh") for (const e of emailsRh) add(e, "", item);
  }

  let enviados = 0;
  for (const [email, p] of porPessoa) {
    p.itens.sort((x, y) => Number(y.atrasado) - Number(x.atrasado));
    const { assunto, html } = emailResumoDiario({ nome: p.nome || "equipe RH", itens: p.itens });
    await enviarEmail([email], assunto, html);
    enviados++;
  }
  return NextResponse.json({ ok: true, enviados });
}
