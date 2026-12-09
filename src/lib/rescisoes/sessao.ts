import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Papel = "rh" | "obra";

export type SessaoRescisao = {
  userId: string;
  email: string;
  nome: string;
  papel: Papel;
};

/** Quem está logado no módulo de Rescisões: RH (admin) ou usuário de obra.
 *  null = sem acesso ao módulo. */
export const getSessaoRescisao = cache(
  async (): Promise<SessaoRescisao | null> => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: admin } = await supabase
      .from("admin_users")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    const email = user.email ?? "";
    if (admin) {
      return {
        userId: user.id,
        email,
        nome: nomeDoEmail(email, user.user_metadata?.nome),
        papel: "rh",
      };
    }

    const { data: obra } = await supabase
      .from("rescisao_usuarios")
      .select("nome, email")
      .eq("id", user.id)
      .eq("ativo", true)
      .maybeSingle();
    if (obra) {
      return { userId: user.id, email, nome: obra.nome, papel: "obra" };
    }
    return null;
  }
);

function nomeDoEmail(email: string, meta?: unknown): string {
  if (typeof meta === "string" && meta.trim()) return meta.trim();
  const base = email.split("@")[0] ?? email;
  return base
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}
