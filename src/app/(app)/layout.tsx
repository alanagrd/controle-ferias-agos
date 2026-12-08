import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/components/app-header";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Área administrativa: só admin (RH). Usuário de obra vai para Rescisões;
  // colaborador vai para o portal dele.
  const { data: adminRow } = await supabase
    .from("admin_users")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (!adminRow) {
    const { data: obraRow } = await supabase
      .from("rescisao_usuarios")
      .select("id")
      .eq("id", user.id)
      .eq("ativo", true)
      .maybeSingle();
    redirect(obraRow ? "/rescisoes" : "/colaborador/holerites");
  }

  return (
    <div className="min-h-screen bg-agos-gray-light dark:bg-slate-950 transition-colors">
      <AppHeader email={user.email} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">{children}</main>
    </div>
  );
}
