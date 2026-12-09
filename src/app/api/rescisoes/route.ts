import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import {
  HORAS_CAMPOS,
  TIPOS,
  calcPrazoPagamento,
  type Horas,
  type ItemBD,
  type RescisaoRow,
} from "@/lib/rescisoes/regras";
import { notificarEtapa, registrarEvento } from "@/lib/rescisoes/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Corpo = {
  id?: string;
  funcionarioId?: string;
  tipo?: string;
  avisoPrevio?: string;
  dataDesligamento?: string;
  motivo?: string;
  horas?: Record<string, unknown>;
  itens?: { tipo?: string; descricao?: string; valor?: unknown }[];
  devolucao?: Record<string, unknown>;
  observacoes?: string;
};

/** "1.234,56" ou "89.90" → número. */
function numeroBr(v: unknown): number {
  const t = String(v ?? "").trim();
  const n = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(n) || 0;
}

function limpar(b: Corpo) {
  const horas: Horas = {};
  for (const c of HORAS_CAMPOS) {
    const n = Number(String(b.horas?.[c.key] ?? "").replace(",", "."));
    if (Number.isFinite(n) && n > 0) horas[c.key] = Math.round(n * 100) / 100;
  }
  const itens: ItemBD[] = (b.itens ?? [])
    .map((i) => ({
      tipo: (i.tipo === "beneficio" ? "beneficio" : "desconto") as ItemBD["tipo"],
      descricao: String(i.descricao ?? "").trim(),
      valor: Math.round(numeroBr(i.valor) * 100) / 100 || 0,
    }))
    .filter((i) => i.descricao || i.valor);
  const devolucao: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(b.devolucao ?? {})) devolucao[k] = !!v;
  return { horas, itens, devolucao };
}

function validar(b: Corpo): string | null {
  if (!TIPOS.some((t) => t.id === b.tipo)) return "Escolha o tipo de desligamento.";
  if (!["indenizado", "trabalhado", "nao_se_aplica"].includes(b.avisoPrevio ?? "")) return "Escolha o aviso prévio.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dataDesligamento ?? "")) return "Informe o último dia de trabalho.";
  return null;
}

/** Abre uma solicitação de rescisão. */
export async function POST(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Corpo;
  const erro = validar(b);
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });
  if (!b.funcionarioId) return NextResponse.json({ error: "Escolha o funcionário." }, { status: 400 });

  const supabase = await createClient();
  const { data: f } = await supabase
    .rpc("rescisao_funcionario", { fid: b.funcionarioId })
    .maybeSingle<{ id: string; nome: string; codigo: string | null; cargo: string | null; obra: string | null; cliente: string | null; admissao: string | null; empresa_id: string | null }>();
  if (!f) return NextResponse.json({ error: "Funcionário não encontrado ou inativo." }, { status: 404 });

  const { data: aberta } = await supabase
    .from("rescisoes")
    .select("id")
    .eq("funcionario_id", f.id)
    .not("etapa", "in", "(concluida,cancelada)")
    .maybeSingle();
  if (aberta)
    return NextResponse.json({ error: "Já existe uma rescisão em andamento para este funcionário.", id: aberta.id }, { status: 409 });

  const { horas, itens, devolucao } = limpar(b);
  const { data: nova, error } = await supabase
    .from("rescisoes")
    .insert({
      funcionario_id: f.id,
      func_nome: f.nome,
      func_codigo: f.codigo,
      func_cargo: f.cargo,
      func_obra: f.obra,
      func_cliente: f.cliente,
      func_admissao: f.admissao,
      empresa_id: f.empresa_id,
      tipo: b.tipo,
      aviso_previo: b.avisoPrevio,
      data_desligamento: b.dataDesligamento,
      motivo: b.motivo?.trim() || null,
      horas,
      itens,
      devolucao,
      observacoes: b.observacoes?.trim() || null,
      prazo_pagamento: calcPrazoPagamento(b.dataDesligamento!),
      solicitante_id: s.userId,
      solicitante_nome: s.nome,
      solicitante_email: s.email,
    })
    .select("*")
    .single();
  if (error || !nova) return NextResponse.json({ error: error?.message ?? "Erro ao salvar." }, { status: 500 });

  await registrarEvento(supabase, s, nova.id, "abriu a solicitação");
  await notificarEtapa(
    supabase,
    nova as RescisaoRow,
    "analise_rh",
    "Nova solicitação de rescisão",
    `${s.nome} abriu uma solicitação de rescisão. Analise e aprove ou devolva com pendência.`
  );
  return NextResponse.json({ id: nova.id });
}

/** Edita a solicitação (enquanto está na análise ou com pendência). */
export async function PUT(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Corpo;
  if (!b.id) return NextResponse.json({ error: "id obrigatório." }, { status: 400 });
  const erro = validar(b);
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });

  const supabase = await createClient();
  const { data: r } = await supabase.from("rescisoes").select("etapa").eq("id", b.id).maybeSingle();
  if (!r) return NextResponse.json({ error: "Rescisão não encontrada." }, { status: 404 });
  if (!["analise_rh", "pendencia_obra"].includes(r.etapa))
    return NextResponse.json({ error: "Depois que o RH aprova, a solicitação não pode mais ser editada." }, { status: 409 });

  const { horas, itens, devolucao } = limpar(b);
  const { error } = await supabase
    .from("rescisoes")
    .update({
      tipo: b.tipo,
      aviso_previo: b.avisoPrevio,
      data_desligamento: b.dataDesligamento,
      prazo_pagamento: calcPrazoPagamento(b.dataDesligamento!),
      motivo: b.motivo?.trim() || null,
      horas,
      itens,
      devolucao,
      observacoes: b.observacoes?.trim() || null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", b.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await registrarEvento(supabase, s, b.id, "editou a solicitação");
  return NextResponse.json({ id: b.id });
}
