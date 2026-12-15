// E-mails do módulo de Rescisões (Resend, mesmo domínio do Portal DS).
// Sem RESEND_API_KEY configurada, não envia nada e só registra no log.

const FROM = "AGOS Rescisões <notificacoes@mail.agosservicos.com.br>";

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
}

export async function enviarEmail(para: string[], assunto: string, html: string) {
  const destinatarios = [...new Set(para.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (destinatarios.length === 0) return;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[rescisoes/email] RESEND_API_KEY ausente; e-mail não enviado:", assunto);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: destinatarios, subject: assunto, html }),
    });
    if (!res.ok) console.error("[rescisoes/email] falha", res.status, await res.text());
  } catch (e) {
    console.error("[rescisoes/email] erro", e);
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function moldura(conteudo: string): string {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#fafaf8;font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c1c1a;">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #ecece8;border-radius:12px;">
<tr><td style="padding:22px 28px;border-bottom:1px solid #ecece8;">
<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#8bab3e;margin-right:8px;"></span>
<span style="font-size:15px;font-weight:600;">Rescisões · AGOS</span></td></tr>
<tr><td style="padding:28px;">${conteudo}</td></tr>
<tr><td style="padding:14px 28px;border-top:1px solid #ecece8;font-size:11px;color:#a3a39c;text-align:center;">E-mail automático do Controle RH. Não responda.</td></tr>
</table></td></tr></table></body></html>`;
}

function botao(label: string, href: string): string {
  return `<a href="${href}" style="display:inline-block;background:#1c1c1a;color:#fff;font-size:14px;font-weight:500;text-decoration:none;padding:11px 20px;border-radius:8px;">${esc(label)}</a>`;
}

/** Aviso imediato de mudança de etapa. */
export function emailMudancaEtapa(p: {
  id: string;
  funcionario: string;
  obra: string | null;
  titulo: string;
  texto: string;
  mensagem?: string | null;
}) {
  const link = `${appUrl()}/rescisoes/${p.id}`;
  const msg = p.mensagem
    ? `<div style="margin:16px 0;padding:12px 14px;background:#f1f1ec;border-radius:8px;font-size:14px;white-space:pre-wrap;">${esc(p.mensagem)}</div>`
    : "";
  return {
    assunto: `${p.titulo} · ${p.funcionario}`,
    html: moldura(`
<p style="margin:0 0 4px;font-size:13px;color:#6b6b66;">${esc(p.funcionario)}${p.obra ? " · " + esc(p.obra) : ""}</p>
<h1 style="margin:0 0 12px;font-size:20px;font-weight:600;letter-spacing:-0.2px;">${esc(p.titulo)}</h1>
<p style="margin:0 0 8px;font-size:14px;line-height:1.55;color:#4a4a46;">${esc(p.texto)}</p>
${msg}
<p style="margin:20px 0 0;">${botao("Abrir rescisão", link)}</p>`),
  };
}

/** Aviso de solicitação excluída (sem link: a rescisão não existe mais). */
export function emailExclusao(p: { funcionario: string; obra: string | null; quem: string; motivo?: string | null }) {
  const msg = p.motivo
    ? `<div style="margin:16px 0 0;padding:12px 14px;background:#f1f1ec;border-radius:8px;font-size:14px;white-space:pre-wrap;">${esc(p.motivo)}</div>`
    : "";
  return {
    assunto: `Solicitação excluída · ${p.funcionario}`,
    html: moldura(`
<p style="margin:0 0 4px;font-size:13px;color:#6b6b66;">${esc(p.funcionario)}${p.obra ? " · " + esc(p.obra) : ""}</p>
<h1 style="margin:0 0 12px;font-size:20px;font-weight:600;letter-spacing:-0.2px;">Solicitação de rescisão excluída</h1>
<p style="margin:0;font-size:14px;line-height:1.55;color:#4a4a46;">${esc(p.quem)} excluiu esta solicitação. O funcionário não será mais desligado por ela.</p>
${msg}`),
  };
}

/** Resumo diário (8h) com o que está pendente para a pessoa. */
export function emailResumoDiario(p: {
  nome: string;
  itens: { id: string; funcionario: string; obra: string | null; etapa: string; prazo: string; atrasado: boolean }[];
}) {
  const linhas = p.itens
    .map(
      (i) => `<tr>
<td style="padding:10px 0;border-bottom:1px solid #ecece8;font-size:14px;">
<a href="${appUrl()}/rescisoes/${i.id}" style="color:#1c1c1a;font-weight:500;text-decoration:none;">${esc(i.funcionario)}</a>
<div style="font-size:12px;color:#6b6b66;">${i.obra ? esc(i.obra) + " · " : ""}${esc(i.etapa)}</div></td>
<td style="padding:10px 0;border-bottom:1px solid #ecece8;font-size:12px;text-align:right;color:${i.atrasado ? "#9b2c2c" : "#6b6b66"};font-weight:${i.atrasado ? 600 : 400};">${esc(i.prazo)}</td></tr>`
    )
    .join("");
  const n = p.itens.length;
  return {
    assunto: `Rescisões: ${n} pendência${n === 1 ? "" : "s"} com você hoje`,
    html: moldura(`
<h1 style="margin:0 0 6px;font-size:20px;font-weight:600;">Bom dia, ${esc(p.nome.split(" ")[0])}</h1>
<p style="margin:0 0 18px;font-size:14px;color:#4a4a46;">Estas rescisões estão aguardando você:</p>
<table width="100%" cellpadding="0" cellspacing="0">${linhas}</table>
<p style="margin:22px 0 0;">${botao("Abrir painel de rescisões", `${appUrl()}/rescisoes`)}</p>`),
  };
}

/** Confirmação para quem abriu pelo link externo (sem link: não tem acesso ao portal). */
export function emailConfirmacaoLink(p: {
  nome: string;
  funcionario: string;
  obra: string | null;
  linhas: [string, string][];
}) {
  const tabela = p.linhas
    .map(
      ([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px solid #ecece8;font-size:13px;color:#6b6b66;width:42%;">${esc(k)}</td>
<td style="padding:7px 0;border-bottom:1px solid #ecece8;font-size:14px;white-space:pre-wrap;">${esc(v)}</td></tr>`
    )
    .join("");
  return {
    assunto: `Solicitação de rescisão recebida · ${p.funcionario}`,
    html: moldura(`
<h1 style="margin:0 0 6px;font-size:20px;font-weight:600;">Solicitação recebida</h1>
<p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#4a4a46;">Olá, ${esc(p.nome.split(" ")[0])}. A AGOS recebeu a solicitação de rescisão abaixo e vai cuidar de todas as etapas seguintes (aviso, exame demissional, cálculo, pagamento e assinaturas). Você não precisa fazer mais nada.</p>
<table width="100%" cellpadding="0" cellspacing="0">${tabela}</table>
<p style="margin:18px 0 0;font-size:13px;color:#6b6b66;">Se algum dado estiver errado, fale com o RH da AGOS.</p>`),
  };
}
