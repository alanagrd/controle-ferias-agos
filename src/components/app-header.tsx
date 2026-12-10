import Link from "next/link";
import LogoutButton from "@/app/(app)/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { ModuleTabs, ModuleSubNav } from "@/components/module-nav";

/** Cabeçalho branco do portal. `obra` = usuário de obra: sem abas de
 *  módulo, só o submenu de Rescisões. */
export function AppHeader({
  email,
  obra = false,
}: {
  email: string | undefined;
  obra?: boolean;
}) {
  return (
    <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-6">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="inline-block w-2 h-2 rounded-full bg-agos-green" />
          <span className="font-semibold text-[15px] tracking-tight text-slate-900 dark:text-slate-100">
            {obra ? "Rescisões" : "Controle RH"}
          </span>
        </div>
        <div className="flex-1 min-w-0 overflow-x-auto">
          {!obra && <ModuleTabs />}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[13px] text-slate-500 dark:text-slate-400 hidden lg:inline mr-2">
            {email}
          </span>
          <ThemeToggle />
          <Link
            href="/conta/senha"
            className="text-[13px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            Trocar senha
          </Link>
          <LogoutButton />
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <ModuleSubNav obra={obra} />
      </div>
    </header>
  );
}
