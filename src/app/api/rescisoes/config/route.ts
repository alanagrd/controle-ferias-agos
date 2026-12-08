import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") return NextResponse.json({ error: "Só o RH." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as {
    emailsRh?: string[];
    razaoSocial?: string;
    cnpj?: string;
    endereco?: string;
    cidade?: string;
  } | null;
  const emails = (b?.emailsRh ?? [])
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  const supabase = await createClient();
  const { error } = await supabase
    .from("rescisao_config")
    .update({
      emails_rh: [...new Set(emails)],
      empregador_razao_social: b?.razaoSocial?.trim() || null,
      empregador_cnpj: b?.cnpj?.trim() || null,
      empregador_endereco: b?.endereco?.trim() || null,
      empregador_cidade: b?.cidade?.trim() || null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
