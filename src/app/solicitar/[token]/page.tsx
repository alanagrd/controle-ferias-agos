import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { linkPorToken } from "@/lib/rescisoes/link-publico";
import FormularioExterno from "./formulario";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Solicitação de rescisão — AGOS",
  robots: { index: false, follow: false },
};

// Formulário externo (sem login) para clientes sem usuário no portal, como as
// obras da Geosonda. O token do link é validado aqui e de novo em cada API.
export default async function SolicitarPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const link = await linkPorToken(createAdminClient(), token);

  return (
    <div className="min-h-screen bg-agos-gray-light dark:bg-slate-950">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-2.5">
          <span className="inline-block w-2 h-2 rounded-full bg-agos-green" />
          <span className="font-semibold text-[15px] tracking-tight text-slate-900 dark:text-slate-100">
            AGOS · Solicitação de rescisão
          </span>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {link ? (
          <FormularioExterno token={token} cliente={link.nome} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Link inválido ou desativado</h1>
            <p className="text-sm text-slate-500 mt-2">Peça o link atualizado ao RH da AGOS.</p>
          </div>
        )}
      </main>
    </div>
  );
}
