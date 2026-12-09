import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { emailsRh } from "@/lib/rescisoes/servidor";
import { emailExclusao, enviarEmail } from "@/lib/rescisoes/email";
import { podeExcluir, type RescisaoRow } from "@/lib/rescisoes/regras";

export const dynamic = "force-dynamic";

/** Exclui a solicitação de vez (registro, histórico e arquivos). */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const motivo = typeof body?.motivo === "string" ? body.motivo.trim() : "";

  const supabase = await createClient();
  const { data } = await supabase.from("rescisoes").select("*").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Rescisão não encontrada." }, { status: 404 });
  const r = data as RescisaoRow;
  if (!podeExcluir(r.etapa, s.papel))
    return NextResponse.json(
      {
        error:
          s.papel === "obra"
            ? "O RH já está calculando esta rescisão. Peça ao RH para excluir."
            : "Rescisão concluída não pode ser excluída.",
      },
      { status: 403 }
    );

  // Arquivos primeiro; documentos e eventos saem junto com a rescisão (cascade).
  const { data: docs } = await supabase.from("rescisao_documentos").select("storage_path").eq("rescisao_id", id);
  const caminhos = (docs ?? []).map((d) => d.storage_path as string).filter(Boolean);
  if (caminhos.length) await supabase.storage.from("rescisoes").remove(caminhos);

  const { error } = await supabase.from("rescisoes").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Avisa o outro lado: RH (e o solicitante, se não foi ele quem excluiu).
  const para = await emailsRh(supabase);
  if (r.solicitante_email && r.solicitante_email.toLowerCase() !== s.email?.toLowerCase()) para.push(r.solicitante_email);
  const outros = para.filter((e) => e.toLowerCase() !== s.email?.toLowerCase());
  const { assunto, html } = emailExclusao({ funcionario: r.func_nome, obra: r.func_obra, quem: s.nome, motivo });
  await enviarEmail(outros, assunto, html);

  return NextResponse.json({ ok: true });
}
