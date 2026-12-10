"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const MIN = 8;

export default function TrocarSenhaForm({
  obrigatorio,
  email,
  destino,
}: {
  obrigatorio: boolean;
  email: string;
  destino: string;
}) {
  const router = useRouter();
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [pronto, setPronto] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (senha.length < MIN) return setErro(`A nova senha precisa ter pelo menos ${MIN} caracteres.`);
    if (senha !== confirma) return setErro("As senhas não conferem.");
    setSalvando(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        setErro(
          /different|same/i.test(error.message)
            ? "A nova senha precisa ser diferente da atual."
            : "Não foi possível alterar a senha. Tente novamente."
        );
        return;
      }
      // Libera o acesso de quem estava com senha provisória (no-op para o RH).
      const { error: e2 } = await supabase.rpc("rescisao_senha_trocada");
      if (e2) {
        setErro("Senha alterada, mas houve um problema ao liberar o acesso. Recarregue a página.");
        return;
      }
      if (obrigatorio) {
        router.replace(destino);
        router.refresh();
      } else {
        setPronto(true);
        setSenha("");
        setConfirma("");
      }
    } finally {
      setSalvando(false);
    }
  }

  async function sair() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-agos-gray-light dark:bg-slate-950 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {obrigatorio ? "Criar sua senha" : "Trocar senha"}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {obrigatorio
              ? "Você entrou com uma senha provisória. Antes de continuar, defina uma senha sua."
              : email}
          </p>
        </div>
        {pronto ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-center">
            <div className="text-sm text-[#4F6B1F]">Senha alterada. Use a nova senha no próximo login.</div>
            <Link href={destino} className="inline-block text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline">
              Voltar ao portal
            </Link>
          </div>
        ) : (
          <form
            onSubmit={salvar}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
          >
            <div>
              <label className="block text-sm font-medium mb-1">Nova senha</label>
              <input
                type="password"
                autoComplete="new-password"
                className="input w-full"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoFocus
              />
              <div className="text-[12px] text-slate-500 mt-1">Mínimo de {MIN} caracteres.</div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Confirmar nova senha</label>
              <input
                type="password"
                autoComplete="new-password"
                className="input w-full"
                value={confirma}
                onChange={(e) => setConfirma(e.target.value)}
              />
            </div>
            {erro && <div className="text-sm text-red-600 dark:text-red-400">{erro}</div>}
            <button
              type="submit"
              disabled={salvando}
              className="w-full bg-agos-charcoal hover:bg-black dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white disabled:opacity-60 text-white font-medium rounded-lg py-2.5 transition"
            >
              {salvando ? "Salvando..." : obrigatorio ? "Salvar e entrar" : "Salvar nova senha"}
            </button>
            <div className="text-center">
              {obrigatorio ? (
                <button type="button" onClick={sair} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  Sair
                </button>
              ) : (
                <Link href={destino} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  Cancelar
                </Link>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
