"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btnPrimario, btnSecundario, card, label, pill } from "../ui";

export type LinkExterno = { id: string; nome: string; token: string; ativo: boolean; clientes: string[] };

export type UsuarioObra = { id: string; nome: string; email: string; ativo: boolean; criado_em: string };

type Inicial = { emailsRh: string[]; razaoSocial: string; cnpj: string; endereco: string; cidade: string };

export default function ConfigClient({
  inicial,
  usuarios,
  links,
  origem,
  clientes,
}: {
  inicial: Inicial;
  usuarios: UsuarioObra[];
  links: LinkExterno[];
  origem: string;
  clientes: string[];
}) {
  const router = useRouter();
  const [emails, setEmails] = useState(inicial.emailsRh.join("\n"));
  const [emp, setEmp] = useState({ razaoSocial: inicial.razaoSocial, cnpj: inicial.cnpj, endereco: inicial.endereco, cidade: inicial.cidade });
  const [salvo, setSalvo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState<{ email: string; senha: string } | null>(null);

  async function salvar() {
    setErro(null);
    setSalvo(null);
    setOcupado(true);
    const res = await fetch("/api/rescisoes/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailsRh: emails.split(/[\s,;]+/), ...emp }),
    });
    const j = await res.json().catch(() => ({}));
    setOcupado(false);
    if (!res.ok) return setErro(j.error ?? "Erro ao salvar.");
    setSalvo("Configuração salva.");
    router.refresh();
  }

  async function criarUsuario() {
    setErro(null);
    setSenha(null);
    setOcupado(true);
    const res = await fetch("/api/rescisoes/usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome, email }),
    });
    const j = await res.json().catch(() => ({}));
    setOcupado(false);
    if (!res.ok) return setErro(j.error ?? "Erro ao criar.");
    setSenha({ email, senha: j.senha });
    setNome("");
    setEmail("");
    router.refresh();
  }

  const [copiado, setCopiado] = useState<string | null>(null);
  const urlLink = (l: LinkExterno) => `${origem}/solicitar/${l.token}`;

  async function alterarLink(l: LinkExterno, corpo: { novoToken?: boolean; ativo?: boolean; clientes?: string[] }) {
    if (corpo.novoToken && !confirm("Gerar um link novo? O link atual para de funcionar e você vai precisar mandar o novo para os clientes.")) return;
    if (corpo.clientes && corpo.clientes.length === 0) return setErro("Deixe pelo menos um cliente marcado no link externo.");
    setErro(null);
    setOcupado(true);
    const res = await fetch("/api/rescisoes/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: l.id, ...corpo }),
    });
    const j = await res.json().catch(() => ({}));
    setOcupado(false);
    if (!res.ok) return setErro(j.error ?? "Erro.");
    router.refresh();
  }

  async function alterar(u: UsuarioObra, corpo: { ativo?: boolean; novaSenha?: boolean }) {
    setErro(null);
    setSenha(null);
    setOcupado(true);
    const res = await fetch("/api/rescisoes/usuarios", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, ...corpo }),
    });
    const j = await res.json().catch(() => ({}));
    setOcupado(false);
    if (!res.ok) return setErro(j.error ?? "Erro.");
    if (j.senha) setSenha({ email: u.email, senha: j.senha });
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Configuração de rescisões</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Logins das obras, e-mails do RH e dados da empresa no aviso.</p>
      </div>

      {erro && <div className="rounded-lg bg-[#FBE9E9] text-[#9B2C2C] px-4 py-3 text-sm">{erro}</div>}

      <section className={`${card} p-5 space-y-4`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Usuários de obra</h2>
          <p className="text-[13px] text-slate-500">Cada administrador de obra tem o próprio login. Eles veem todo o módulo de Rescisões e nada além dele.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="input flex-1 min-w-[180px]" placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          <input className="input flex-1 min-w-[220px]" placeholder="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button onClick={criarUsuario} disabled={ocupado || !nome.trim() || !email.trim()} className={btnPrimario}>
            Criar login
          </button>
        </div>
        {senha && (
          <div className="rounded-lg bg-[#EEF3E2] text-[#4F6B1F] px-4 py-3 text-sm">
            Login de <b>{senha.email}</b> pronto. Senha provisória: <code className="font-mono font-semibold">{senha.senha}</code>
            <div className="text-[12px] mt-1">Anote agora: ela não aparece de novo. O acesso é pela mesma tela de login do Controle RH.</div>
          </div>
        )}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {usuarios.length === 0 && <li className="py-3 text-sm text-slate-400">Nenhum usuário de obra ainda.</li>}
          {usuarios.map((u) => (
            <li key={u.id} className="py-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{u.nome}</div>
                <div className="text-[12px] text-slate-500">{u.email}</div>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${u.ativo ? pill.ok : pill.neutro}`}>{u.ativo ? "Ativo" : "Inativo"}</span>
              <button onClick={() => alterar(u, { novaSenha: true })} disabled={ocupado} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                Nova senha
              </button>
              <button onClick={() => alterar(u, { ativo: !u.ativo })} disabled={ocupado} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                {u.ativo ? "Desativar" : "Reativar"}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} p-5 space-y-4`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Link externo de solicitação</h2>
          <p className="text-[13px] text-slate-500">
            Para clientes sem login no portal: quem tem o link abre a solicitação e recebe a confirmação por e-mail. A busca só mostra funcionários dos clientes marcados. As etapas seguintes ficam todas com o RH.
          </p>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {links.map((l) => (
            <li key={l.id} className="py-3 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1 text-sm font-medium text-slate-900 dark:text-slate-100">Clientes atendidos pelo link</div>
                <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${l.ativo ? pill.ok : pill.neutro}`}>{l.ativo ? "Ativo" : "Desativado"}</span>
                <button onClick={() => alterarLink(l, { novoToken: true })} disabled={ocupado} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  Gerar novo link
                </button>
                <button onClick={() => alterarLink(l, { ativo: !l.ativo })} disabled={ocupado} className="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  {l.ativo ? "Desativar" : "Reativar"}
                </button>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {clientes.map((c) => (
                  <label key={c} className="inline-flex items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      disabled={ocupado}
                      checked={l.clientes.includes(c)}
                      onChange={(e) =>
                        alterarLink(l, { clientes: e.target.checked ? [...l.clientes, c] : l.clientes.filter((x) => x !== c) })
                      }
                    />
                    {c}
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <input readOnly className="input flex-1 font-mono text-[12px]" value={urlLink(l)} onFocus={(e) => e.target.select()} />
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(urlLink(l));
                    setCopiado(l.id);
                    setTimeout(() => setCopiado(null), 2000);
                  }}
                  className={btnSecundario}
                >
                  {copiado === l.id ? "Copiado" : "Copiar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} p-5 space-y-4`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">E-mails do RH</h2>
          <p className="text-[13px] text-slate-500">Recebem os avisos quando uma rescisão chega ao RH e o resumo diário das 8h. Um por linha.</p>
        </div>
        <textarea rows={3} className="input font-mono text-[13px]" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="rh@agosservicos.com.br" />
      </section>

      <section className={`${card} p-5 space-y-4`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Empresa no aviso de dispensa</h2>
          <p className="text-[13px] text-slate-500">Cabeçalho e local do aviso gerado pelo sistema.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className={label}>Razão social</label>
            <input className="input" value={emp.razaoSocial} onChange={(e) => setEmp({ ...emp, razaoSocial: e.target.value })} />
          </div>
          <div>
            <label className={label}>CNPJ</label>
            <input className="input" value={emp.cnpj} onChange={(e) => setEmp({ ...emp, cnpj: e.target.value })} />
          </div>
          <div>
            <label className={label}>Cidade (para a data do aviso)</label>
            <input className="input" value={emp.cidade} onChange={(e) => setEmp({ ...emp, cidade: e.target.value })} placeholder="Rio de Janeiro" />
          </div>
          <div className="sm:col-span-2">
            <label className={label}>Endereço</label>
            <input className="input" value={emp.endereco} onChange={(e) => setEmp({ ...emp, endereco: e.target.value })} />
          </div>
        </div>
      </section>

      <div className="flex items-center justify-end gap-3">
        {salvo && <span className="text-[13px] text-[#4F6B1F]">{salvo}</span>}
        <button
          onClick={() => {
            setEmails(inicial.emailsRh.join("\n"));
            setEmp({ razaoSocial: inicial.razaoSocial, cnpj: inicial.cnpj, endereco: inicial.endereco, cidade: inicial.cidade });
          }}
          className={btnSecundario}
        >
          Descartar
        </button>
        <button onClick={salvar} disabled={ocupado} className={btnPrimario}>
          Salvar configuração
        </button>
      </div>
    </div>
  );
}
