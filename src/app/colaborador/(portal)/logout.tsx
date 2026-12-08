"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ColaboradorLogout() {
  const router = useRouter();
  async function sair() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/colaborador/login");
    router.refresh();
  }
  return (
    <button
      onClick={sair}
      className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg px-3 py-1.5 transition"
    >
      Sair
    </button>
  );
}
