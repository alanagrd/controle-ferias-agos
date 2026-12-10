"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const TABELAS = ["rescisoes", "rescisao_documentos", "rescisao_eventos"] as const;

/** Mantém as telas de Rescisões em dia sem F5: qualquer mudança (nova
 *  solicitação, documento, etapa, comentário) recarrega os dados da página.
 *  Também atualiza ao voltar para a aba, para cobrir conexões que caíram. */
export default function AtualizadorRescisoes() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    // Várias mudanças juntas (ex.: anexo + evento) viram uma atualização só.
    const atualizar = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 800);
    };

    let canal: ReturnType<typeof supabase.channel> | null = null;
    let ativo = true;
    // O Realtime aplica o RLS: precisa do token do usuário logado, senão não
    // recebe nenhuma mudança.
    supabase.auth.getSession().then(async ({ data }) => {
      if (!ativo) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      let c = supabase.channel("rescisoes-ao-vivo");
      for (const t of TABELAS)
        c = c.on("postgres_changes", { event: "*", schema: "public", table: t }, atualizar);
      canal = c.subscribe();
    });

    // Renova o token do Realtime quando a sessão é renovada (a cada ~1h).
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, sessao) => {
      if (sessao?.access_token) supabase.realtime.setAuth(sessao.access_token);
    });

    const aoVoltar = () => {
      if (document.visibilityState === "visible") atualizar();
    };
    document.addEventListener("visibilitychange", aoVoltar);

    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", aoVoltar);
      ativo = false;
      sub.subscription.unsubscribe();
      if (canal) supabase.removeChannel(canal);
    };
  }, [router]);

  return null;
}
