// Formulário externo de solicitação (ex.: obras da Geosonda, que não têm
// usuário no portal). Tudo roda no servidor com a service_role: o token do
// link é a única "senha", e as buscas/envios têm limite por IP.
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Um link serve vários clientes (ex.: Geosonda e Fundac): `clientes` são os
 *  começos da razão social do cliente no cadastro de funcionários. */
export type LinkExterno = { id: string; nome: string; clientes: string[] };

export async function linkPorToken(admin: SupabaseClient, token: string | null | undefined): Promise<LinkExterno | null> {
  const t = (token ?? "").trim();
  if (!/^[a-z0-9-]{8,80}$/.test(t)) return null;
  const { data } = await admin
    .from("rescisao_links")
    .select("id, nome, clientes")
    .eq("token", t)
    .eq("ativo", true)
    .maybeSingle();
  const link = data as LinkExterno | null;
  return link && link.clientes?.length ? link : null;
}

/** Filtro do PostgREST: cliente começa com algum dos prefixos do link. */
export function filtroClientes(link: LinkExterno): string {
  return link.clientes
    .map((c) => c.replace(/[^A-Za-z0-9 À-ú.&-]/g, "").trim())
    .filter(Boolean)
    .map((c) => `cliente_razao_social.ilike."${c}%"`)
    .join(",");
}

// Sem letras/números que se confundem (0/o, 1/l/i).
const ALFABETO = "23456789abcdefghjkmnpqrstuvwxyz";

/** Código curto e sem nome de cliente ("k7m3p9xq"): o código aleatório
 *  impede adivinhar o link (e as buscas têm limite por IP). */
export function gerarToken(): string {
  const bytes = randomBytes(8);
  let cod = "";
  for (const b of bytes) cod += ALFABETO[b % ALFABETO.length];
  return cod;
}

export function ipDe(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "?").trim();
}

/** Registra o acesso e diz se o IP passou do limite na janela. */
export async function excedeuLimite(
  admin: SupabaseClient,
  ip: string,
  tipo: "busca" | "envio",
  max: number,
  janelaMin: number
): Promise<boolean> {
  const desde = new Date(Date.now() - janelaMin * 60_000).toISOString();
  const { count } = await admin
    .from("rescisao_link_log")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .eq("tipo", tipo)
    .gte("criado_em", desde);
  if ((count ?? 0) >= max) return true;
  await admin.from("rescisao_link_log").insert({ ip, tipo });
  return false;
}

/** "ana  silva%" → "ana silva" sem curingas do ILIKE. */
export function termoBusca(q: string): string {
  return q.replace(/[%_\\,()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
