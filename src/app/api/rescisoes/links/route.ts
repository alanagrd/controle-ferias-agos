import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { gerarToken } from "@/lib/rescisoes/link-publico";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gera um código novo para o link externo (o antigo para de funcionar), liga/desliga
 *  o link ou troca os clientes atendidos por ele. Só RH. */
export async function POST(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") return NextResponse.json({ error: "Só o RH." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { id?: string; novoToken?: boolean; ativo?: boolean; clientes?: string[] } | null;
  if (!b?.id) return NextResponse.json({ error: "id obrigatório." }, { status: 400 });
  const upd: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (b.novoToken) upd.token = gerarToken();
  if (typeof b.ativo === "boolean") upd.ativo = b.ativo;
  if (Array.isArray(b.clientes))
    upd.clientes = [...new Set(b.clientes.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z0-9][A-Z0-9 .&-]{1,40}$/.test(c)))];
  const supabase = await createClient();
  const { data, error } = await supabase.from("rescisao_links").update(upd).eq("id", b.id).select("id").maybeSingle();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Link não encontrado." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
