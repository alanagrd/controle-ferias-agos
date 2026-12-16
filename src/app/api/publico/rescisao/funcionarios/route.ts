import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { excedeuLimite, filtroClientes, ipDe, linkPorToken, termoBusca } from "@/lib/rescisoes/link-publico";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Busca de funcionário do formulário externo: só ativos dos clientes do link,
 *  a partir de 3 letras, no máximo 8 resultados, sem CPF/matrícula. */
export async function GET(req: NextRequest) {
  const admin = createAdminClient();
  const link = await linkPorToken(admin, req.nextUrl.searchParams.get("t"));
  if (!link) return NextResponse.json({ error: "Link inválido ou desativado." }, { status: 404 });

  const q = termoBusca(req.nextUrl.searchParams.get("q") ?? "");
  if (q.length < 3) return NextResponse.json({ resultados: [] });
  if (await excedeuLimite(admin, ipDe(req), "busca", 40, 1))
    return NextResponse.json({ error: "Muitas buscas em pouco tempo. Aguarde um minuto." }, { status: 429 });

  const { data } = await admin
    .from("rh_funcionarios")
    .select("id, nome, cargo, obra, setor, cliente_razao_social")
    .eq("status", "ATIVO")
    .or(filtroClientes(link))
    .ilike("nome", `%${q}%`)
    .order("nome")
    .limit(8);
  return NextResponse.json({
    resultados: (data ?? []).map((f) => ({
      id: f.id,
      nome: f.nome,
      cargo: f.cargo,
      obra: f.obra || f.setor || null,
      cliente: (f.cliente_razao_social ?? "").split(/[\s-]+/)[0] || null,
    })),
  });
}
