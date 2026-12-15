import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { excedeuLimite, ipDe, linkPorToken } from "@/lib/rescisoes/link-publico";
import {
  AVISO_LABEL,
  DEVOLUCAO_ITENS,
  HORAS_CAMPOS,
  TIPOS,
  calcPrazoPagamento,
  etapaInicial,
  fmtData,
  fmtHoras,
  fmtMoeda,
  fmtPagamento,
  limparLancamentos,
  tipoInfo,
  type AvisoPrevio,
  type RescisaoRow,
} from "@/lib/rescisoes/regras";
import { emailsRh } from "@/lib/rescisoes/servidor";
import { emailConfirmacaoLink, emailMudancaEtapa, enviarEmail } from "@/lib/rescisoes/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Corpo = {
  token?: string;
  funcionarioId?: string;
  tipo?: string;
  avisoPrevio?: string;
  dataDesligamento?: string;
  motivo?: string;
  observacoes?: string;
  horas?: Record<string, unknown>;
  itens?: { tipo?: string; descricao?: string; valor?: unknown }[];
  devolucao?: Record<string, unknown>;
  nome?: string;
  email?: string;
};

const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Abre uma solicitação pelo formulário externo (sem login). */
export async function POST(req: NextRequest) {
  const admin = createAdminClient();
  const b = ((await req.json().catch(() => null)) ?? {}) as Corpo;
  const link = await linkPorToken(admin, b.token);
  if (!link) return NextResponse.json({ error: "Link inválido ou desativado. Peça um link novo ao RH da AGOS." }, { status: 404 });
  if (await excedeuLimite(admin, ipDe(req), "envio", 10, 60))
    return NextResponse.json({ error: "Muitos envios em pouco tempo. Tente de novo mais tarde." }, { status: 429 });

  const nome = txt(b.nome, 120);
  const email = txt(b.email, 160).toLowerCase();
  const motivo = txt(b.motivo, 2000);
  const observacoes = txt(b.observacoes, 2000);
  if (!b.funcionarioId) return NextResponse.json({ error: "Escolha o funcionário." }, { status: 400 });
  if (!TIPOS.some((t) => t.id === b.tipo)) return NextResponse.json({ error: "Escolha o tipo de desligamento." }, { status: 400 });
  if (!["indenizado", "trabalhado", "nao_se_aplica"].includes(b.avisoPrevio ?? ""))
    return NextResponse.json({ error: "Escolha o aviso prévio." }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dataDesligamento ?? "")) return NextResponse.json({ error: "Informe a data da dispensa." }, { status: 400 });
  if (b.tipo === "justa_causa" && !motivo) return NextResponse.json({ error: "Na justa causa, descreva o motivo." }, { status: 400 });
  if (nome.length < 3) return NextResponse.json({ error: "Informe o seu nome." }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Informe um e-mail válido para receber a confirmação." }, { status: 400 });

  const { data: f } = await admin
    .from("rh_funcionarios")
    .select("id, nome, codigo, cargo, obra, setor, cliente_razao_social, admissao, empresa_id")
    .eq("id", b.funcionarioId)
    .eq("status", "ATIVO")
    .ilike("cliente_razao_social", `${link.cliente_prefixo}%`)
    .maybeSingle();
  if (!f) return NextResponse.json({ error: "Funcionário não encontrado ou inativo." }, { status: 404 });

  const { data: aberta } = await admin
    .from("rescisoes")
    .select("id")
    .eq("funcionario_id", f.id)
    .not("etapa", "in", "(concluida,cancelada)")
    .limit(1);
  if (aberta?.length)
    return NextResponse.json({ error: "Já existe uma solicitação de rescisão em andamento para este funcionário." }, { status: 409 });

  const obra = f.obra || f.setor || null;
  const { horas, itens, devolucao } = limparLancamentos(b);
  const { data: nova, error } = await admin
    .from("rescisoes")
    .insert({
      funcionario_id: f.id,
      func_nome: f.nome,
      func_codigo: f.codigo,
      func_cargo: f.cargo,
      func_obra: obra,
      func_cliente: f.cliente_razao_social,
      func_admissao: f.admissao,
      empresa_id: f.empresa_id,
      tipo: b.tipo,
      aviso_previo: b.avisoPrevio,
      data_desligamento: b.dataDesligamento,
      motivo: motivo || null,
      horas,
      itens,
      devolucao,
      observacoes: observacoes || null,
      prazo_pagamento: calcPrazoPagamento(b.dataDesligamento!),
      solicitante_id: null,
      solicitante_nome: nome,
      solicitante_email: email,
      origem: "link",
      etapa: etapaInicial(b.tipo!),
    })
    .select("*")
    .single();
  if (error || !nova) return NextResponse.json({ error: "Não foi possível salvar. Tente de novo." }, { status: 500 });
  const r = nova as RescisaoRow;

  await admin.from("rescisao_eventos").insert({
    rescisao_id: r.id,
    user_id: null,
    user_nome: nome,
    papel: "obra",
    acao: `abriu a solicitação pelo link ${link.nome}`,
    mensagem: `E-mail para contato: ${email}`,
  });

  const linhas: [string, string][] = [
    ["Funcionário", f.nome],
    ["Obra", obra ?? "—"],
    ["Tipo", tipoInfo(r.tipo).label],
    ["Aviso prévio", AVISO_LABEL[r.aviso_previo as AvisoPrevio]],
    ["Data da dispensa", fmtData(r.data_desligamento)],
    ["Pagamento previsto", fmtPagamento(r.prazo_pagamento)],
    ...(motivo ? ([["Motivo", motivo]] as [string, string][]) : []),
    ...HORAS_CAMPOS.filter((h) => horas[h.key]).map((h) => [h.label, fmtHoras(horas[h.key])] as [string, string]),
    ...itens.map((i) => [i.tipo === "beneficio" ? "Benefício" : "Desconto", `${i.descricao || "—"} · ${fmtMoeda(i.valor)}`] as [string, string]),
    ...(Object.keys(devolucao).length
      ? ([["Devolução de itens", DEVOLUCAO_ITENS.filter((d) => devolucao[d.key]).map((d) => d.label).join(", ")]] as [string, string][])
      : []),
    ...(observacoes ? ([["Observações", observacoes]] as [string, string][]) : []),
  ];
  const conf = emailConfirmacaoLink({ nome, funcionario: f.nome, obra, linhas });
  const rh = emailMudancaEtapa({
    id: r.id,
    funcionario: f.nome,
    obra,
    titulo: `Nova solicitação pelo link ${link.nome}`,
    texto: `${nome} (${email}) abriu uma rescisão (${tipoInfo(r.tipo).label}, dispensa em ${fmtData(r.data_desligamento)}). O pagamento deve sair até ${fmtPagamento(r.prazo_pagamento)}. Todas as etapas ficam com o RH.`,
    mensagem: [motivo && `Motivo: ${motivo}`, observacoes && `Observações: ${observacoes}`].filter(Boolean).join("\n") || null,
  });
  await Promise.all([enviarEmail([email], conf.assunto, conf.html), enviarEmail(await emailsRh(admin), rh.assunto, rh.html)]);

  return NextResponse.json({ ok: true, funcionario: f.nome, pagamento: fmtPagamento(r.prazo_pagamento) });
}
