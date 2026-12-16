// Formulário externo de solicitação (ex.: obras da Geosonda, que não têm
// usuário no portal). Tudo roda no servidor com a service_role: o token do
// link é a única "senha", e as buscas/envios têm limite por IP.
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

export type LinkExterno = { id: string; nome: string; cliente_prefixo: string };

export async function linkPorToken(admin: SupabaseClient, token: string | null | undefined): Promise<LinkExterno | null> {
  const t = (token ?? "").trim();
  if (!/^[a-z0-9-]{8,80}$/.test(t)) return null;
  const { data } = await admin
    .from("rescisao_links")
    .select("id, nome, cliente_prefixo")
    .eq("token", t)
    .eq("ativo", true)
    .maybeSingle();
  return (data as LinkExterno | null) ?? null;
}

// Sem letras/números que se confundem (0/o, 1/l/i).
const ALFABETO = "23456789abcdefghjkmnpqrstuvwxyz";

/** Token legível: "geosonda-7k3m9x". O nome ajuda quem recebe; o código
 *  aleatório impede adivinhar o link (e as buscas têm limite por IP). */
export function gerarToken(idLink: string): string {
  const bytes = randomBytes(6);
  let cod = "";
  for (const b of bytes) cod += ALFABETO[b % ALFABETO.length];
  return `${idLink}-${cod}`;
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
