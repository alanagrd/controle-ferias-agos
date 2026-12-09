import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import ConfigClient, { type UsuarioObra } from "./config-client";

export const dynamic = "force-dynamic";

export default async function RescisoesConfigPage() {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") redirect("/rescisoes");
  const supabase = await createClient();
  const [{ data: cfg }, { data: usuarios }] = await Promise.all([
    supabase.from("rescisao_config").select("*").eq("id", 1).maybeSingle(),
    supabase.from("rescisao_usuarios").select("id, nome, email, ativo, criado_em").order("nome"),
  ]);
  return (
    <ConfigClient
      inicial={{
        emailsRh: (cfg?.emails_rh as string[] | null) ?? [],
        razaoSocial: cfg?.empregador_razao_social ?? "",
        cnpj: cfg?.empregador_cnpj ?? "",
        endereco: cfg?.empregador_endereco ?? "",
        cidade: cfg?.empregador_cidade ?? "",
      }}
      usuarios={(usuarios ?? []) as UsuarioObra[]}
    />
  );
}
