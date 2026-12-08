import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { executarAcao } from "@/lib/rescisoes/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]/acao">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { acao?: string; mensagem?: string; categoria?: string } | null;
  let mensagem = b?.mensagem?.trim() || null;
  if (b?.categoria && mensagem) mensagem = `${b.categoria}: ${mensagem}`;
  const supabase = await createClient();
  const r = await executarAcao(supabase, s, id, b?.acao ?? "", mensagem);
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
