import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function senhaProvisoria(): string {
  const alfa = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += alfa[randomInt(alfa.length)];
  return s;
}

/** Cria login de usuário de obra (acesso só ao módulo de Rescisões).
 *  Devolve a senha provisória uma única vez, para o RH repassar. */
export async function POST(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") return NextResponse.json({ error: "Só o RH." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { nome?: string; email?: string } | null;
  const nome = b?.nome?.trim();
  const email = b?.email?.trim().toLowerCase();
  if (!nome || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return NextResponse.json({ error: "Informe nome e e-mail válidos." }, { status: 400 });

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY não configurada (só funciona no ambiente publicado)." },
      { status: 500 }
    );
  }

  const senha = senhaProvisoria();
  const { data: criado, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (error || !criado.user) {
    const msg = /already|registered|exists/i.test(error?.message ?? "")
      ? "Já existe um login com este e-mail."
      : error?.message ?? "Erro ao criar usuário.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const supabase = await createClient();
  const { error: e2 } = await supabase
    .from("rescisao_usuarios")
    .insert({ id: criado.user.id, nome, email, senha_temporaria: true });
  if (e2) {
    await admin.auth.admin.deleteUser(criado.user.id);
    return NextResponse.json({ error: e2.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, senha });
}

/** Ativa/desativa ou gera nova senha provisória. */
export async function PATCH(req: NextRequest) {
  const s = await getSessaoRescisao();
  if (s?.papel !== "rh") return NextResponse.json({ error: "Só o RH." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { id?: string; ativo?: boolean; novaSenha?: boolean } | null;
  if (!b?.id) return NextResponse.json({ error: "id obrigatório." }, { status: 400 });
  const supabase = await createClient();
  if (typeof b.ativo === "boolean") {
    const { error } = await supabase.from("rescisao_usuarios").update({ ativo: b.ativo }).eq("id", b.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (b.novaSenha) {
    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch {
      return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY não configurada." }, { status: 500 });
    }
    const senha = senhaProvisoria();
    const { error } = await admin.auth.admin.updateUserById(b.id, { password: senha });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    // Senha provisória de novo: a pessoa cria a própria no próximo acesso.
    await supabase.from("rescisao_usuarios").update({ senha_temporaria: true }).eq("id", b.id);
    return NextResponse.json({ ok: true, senha });
  }
  return NextResponse.json({ ok: true });
}
