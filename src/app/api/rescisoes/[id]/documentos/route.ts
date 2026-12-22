import { NextRequest, NextResponse } from "next/server";
import * as mupdf from "mupdf";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { desfazerZerada, registrarEvento } from "@/lib/rescisoes/servidor";
import { salvarPdfReduzido } from "@/lib/pdf/reduzir";
import { DOC_LABEL, nomeDocInicial, podeZerar, type DocTipo } from "@/lib/rescisoes/regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Tipos com um arquivo só: um novo envio vira nova versão e aposenta o anterior.
const UNICOS = new Set<DocTipo>(["aviso", "aso", "trct", "extrato_fgts", "comprovante_pagamento"]);
const TIPOS_OBRA = new Set<DocTipo>(["aviso", "aso", "docs_assinados", "anexo"]);

function seguro(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(-80);
}

/** Envia um documento. Dois formatos:
 *  - multipart (file + tipo): PDF passa pela redução antes de ir ao storage;
 *  - JSON {tipo, path, nome, tamanho}: arquivo já subido direto pelo navegador
 *    (fotos já reduzidas no navegador ou PDF grande demais para a Vercel). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/rescisoes/[id]/documentos">) {
  const s = await getSessaoRescisao();
  if (!s) return NextResponse.json({ error: "Sem acesso." }, { status: 401 });
  const { id } = await ctx.params;
  const supabase = await createClient();

  const { data: r } = await supabase.from("rescisoes").select("id, tipo, etapa").eq("id", id).maybeSingle();
  if (!r) return NextResponse.json({ error: "Rescisão não encontrada." }, { status: 404 });
  if (["concluida", "cancelada"].includes(r.etapa))
    return NextResponse.json({ error: "Rescisão encerrada." }, { status: 409 });

  let tipo: DocTipo;
  let path: string;
  let nome: string;
  let tamanho: number;

  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    tipo = String(form.get("tipo") ?? "") as DocTipo;
    if (!(file instanceof File)) return NextResponse.json({ error: "Arquivo não enviado." }, { status: 400 });
    if (!(tipo in DOC_LABEL)) return NextResponse.json({ error: "Tipo de documento inválido." }, { status: 400 });
    if (s.papel === "obra" && !TIPOS_OBRA.has(tipo))
      return NextResponse.json({ error: "Este documento é anexado pelo RH." }, { status: 403 });

    let bytes = new Uint8Array(await file.arrayBuffer());
    nome = file.name || "documento.pdf";
    const ehPdf = file.type === "application/pdf" || /\.pdf$/i.test(nome);
    if (ehPdf) {
      try {
        const src = mupdf.Document.openDocument(bytes, "application/pdf") as mupdf.PDFDocument;
        const dst = new mupdf.PDFDocument();
        const n = src.countPages();
        for (let i = 0; i < n; i++) dst.graftPage(-1, src, i);
        const red = salvarPdfReduzido(dst);
        dst.destroy();
        src.destroy();
        if (red.bytes.length < bytes.length) bytes = new Uint8Array(red.bytes);
      } catch {
        // PDF que o mupdf não abre: guarda como veio.
      }
    }
    tamanho = bytes.length;
    path = `${id}/${tipo}/${Date.now()}_${seguro(nome)}`;
    const up = await supabase.storage
      .from("rescisoes")
      .upload(path, bytes, { contentType: ehPdf ? "application/pdf" : file.type || "application/octet-stream" });
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
  } else {
    const b = (await req.json().catch(() => null)) as { tipo?: string; path?: string; nome?: string; tamanho?: number } | null;
    tipo = String(b?.tipo ?? "") as DocTipo;
    if (!(tipo in DOC_LABEL)) return NextResponse.json({ error: "Tipo de documento inválido." }, { status: 400 });
    if (s.papel === "obra" && !TIPOS_OBRA.has(tipo))
      return NextResponse.json({ error: "Este documento é anexado pelo RH." }, { status: 403 });
    if (!b?.path?.startsWith(`${id}/`)) return NextResponse.json({ error: "Caminho inválido." }, { status: 400 });
    path = b.path;
    nome = b.nome || "documento";
    tamanho = Number(b.tamanho) || 0;
  }

  let versao = 1;
  if (UNICOS.has(tipo)) {
    const { data: ant } = await supabase
      .from("rescisao_documentos")
      .select("versao")
      .eq("rescisao_id", id)
      .eq("tipo", tipo)
      .order("versao", { ascending: false })
      .limit(1);
    versao = (ant?.[0]?.versao ?? 0) + 1;
    await supabase.from("rescisao_documentos").update({ ativo: false }).eq("rescisao_id", id).eq("tipo", tipo);
  }

  const { error } = await supabase.from("rescisao_documentos").insert({
    rescisao_id: id,
    tipo,
    versao,
    storage_path: path,
    nome_arquivo: nome,
    tamanho,
    enviado_por: s.userId,
    enviado_por_nome: s.nome,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rotulo = tipo === "aviso" ? nomeDocInicial(r.tipo) : DOC_LABEL[tipo];
  const txt = versao > 1 ? `anexou ${rotulo} (versão ${versao})` : `anexou ${rotulo}`;
  await registrarEvento(supabase, s, id, txt);
  if (tipo === "comprovante_pagamento") await desfazerZerada(supabase, s, id, "comprovante de pagamento anexado");
  if (tipo === "trct" && podeZerar(r.etapa)) await desfazerZerada(supabase, s, id, "novo TRCT anexado");
  return NextResponse.json({ ok: true, tamanho });
}
