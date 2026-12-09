import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { registrarEvento } from "@/lib/rescisoes/servidor";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]/comentario">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { mensagem?: string } | null;
  if (!b?.mensagem?.trim()) return NextResponse.json({ error: "Escreva a mensagem." }, { status: 400 });
  const supabase = await createClient();
  await registrarEvento(supabase, s, id, "comentou", b.mensagem);
  return NextResponse.json({ ok: true });
}
