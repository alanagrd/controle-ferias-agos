import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import ConfigClient, { type LinkExterno, type UsuarioObra } from "./config-client";

export const dynamic = "force-dynamic";

export default async function RescisoesConfigPage() {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") redirect("/rescisoes");
  const supabase = await createClient();
  const [{ data: cfg }, { data: usuarios }, { data: links }, { data: funcs }] = await Promise.all([
    supabase.from("rescisao_config").select("*").eq("id", 1).maybeSingle(),
    supabase.from("rescisao_usuarios").select("id, nome, email, ativo, criado_em").order("nome"),
    supabase.from("rescisao_links").select("id, nome, token, ativo, clientes").order("nome"),
    fetchAllRows<{ cliente_razao_social: string | null }>((de, ate) =>
      supabase.from("rh_funcionarios").select("cliente_razao_social").eq("status", "ATIVO").order("id").range(de, ate)
    ),
  ]);
  // Clientes para escolher no link externo: primeira palavra da razão social.
  const clientes = [
    ...new Set(funcs.map((f) => (f.cliente_razao_social ?? "").trim().split(/[\s-]+/)[0]?.toUpperCase()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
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
      links={(links ?? []) as LinkExterno[]}
      clientes={clientes}
      origem={await origemDoPedido()}
    />
  );
}

// Endereço amigável do portal: o link externo sai sempre com ele, mesmo
// quando o RH abre o sistema por outro endereço da Vercel.
const ENDERECO_PORTAL = "https://portalrhagos.vercel.app";

async function origemDoPedido(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) return `http://${host}`;
  return ENDERECO_PORTAL;
}
