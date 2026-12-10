import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import AtualizadorRescisoes from "./atualizador";

// Módulo de Rescisões: aberto ao RH (admin) e aos usuários de obra.
export default async function RescisoesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const s = await getSessaoRescisao();
  if (!s) redirect("/login");
  if (s.trocarSenha) redirect("/conta/senha");

  return (
    <div className="min-h-screen bg-agos-gray-light dark:bg-slate-950 transition-colors">
      <AtualizadorRescisoes />
      <AppHeader email={s.email} obra={s.papel === "obra"} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">{children}</main>
    </div>
  );
}
