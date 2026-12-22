import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { desfazerZerada, registrarEvento } from "@/lib/rescisoes/servidor";
import { podeZerar } from "@/lib/rescisoes/regras";

export const dynamic = "force-dynamic";

/** Abre o arquivo (link assinado de 5 minutos). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]/documentos/[docId]">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id, docId } = await ctx.params;
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("rescisao_documentos")
    .select("storage_path")
    .eq("id", docId)
    .eq("rescisao_id", id)
    .maybeSingle();
  if (!d) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const { data, error } = await supabase.storage.from("rescisoes").createSignedUrl(d.storage_path, 300);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Erro." }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

/** Remove um anexo enviado por engano (só quem enviou ou o RH). */
export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]/documentos/[docId]">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id, docId } = await ctx.params;
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("rescisao_documentos")
    .select("id, tipo, versao, storage_path, enviado_por, nome_arquivo")
    .eq("id", docId)
    .eq("rescisao_id", id)
    .maybeSingle();
  if (!d) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  if (s.papel === "obra" && d.enviado_por !== s.userId)
    return NextResponse.json({ error: "Só quem enviou pode remover." }, { status: 403 });
  await supabase.from("rescisao_documentos").delete().eq("id", docId);
  await supabase.storage.from("rescisoes").remove([d.storage_path]);
  // Se era a versão vigente, a anterior volta a valer.
  const { data: ant } = await supabase
    .from("rescisao_documentos")
    .select("id")
    .eq("rescisao_id", id)
    .eq("tipo", d.tipo)
    .order("versao", { ascending: false })
    .limit(1);
  if (ant?.[0]) await supabase.from("rescisao_documentos").update({ ativo: true }).eq("id", ant[0].id);
  await registrarEvento(supabase, s, id, `removeu o arquivo ${d.nome_arquivo}`);
  if (d.tipo === "trct") {
    const { data: r } = await supabase.from("rescisoes").select("etapa").eq("id", id).maybeSingle();
    if (r && podeZerar(r.etapa)) await desfazerZerada(supabase, s, id, "TRCT removido");
  }
  return NextResponse.json({ ok: true });
}
