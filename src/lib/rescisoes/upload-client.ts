"use client";

import { createClient } from "@/lib/supabase/client";

// Limite seguro do corpo de requisição na Vercel (~4,5 MB).
const LIMITE_SERVIDOR = 4 * 1024 * 1024;

/** Foto do celular → JPEG de no máximo 1600 px (algumas centenas de KB). */
export async function reduzirImagem(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * escala);
    const h = Math.round(bmp.height * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
    if (!blob || blob.size >= file.size) return file;
    const nome = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function nomeSeguro(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(-80);
}

/** Envia um documento da rescisão. PDFs pequenos vão pelo servidor (que
 *  reduz o tamanho); fotos são reduzidas aqui e, junto com PDFs grandes,
 *  sobem direto para o storage. */
export async function enviarArquivo(rescisaoId: string, tipo: string, original: File): Promise<void> {
  const ehPdf = original.type === "application/pdf" || /\.pdf$/i.test(original.name);
  const ehImagem = original.type.startsWith("image/");
  const file = ehImagem ? await reduzirImagem(original) : original;

  if (ehPdf && file.size <= LIMITE_SERVIDOR) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("tipo", tipo);
    const res = await fetch(`/api/rescisoes/${rescisaoId}/documentos`, { method: "POST", body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error ?? "Erro ao enviar o arquivo.");
    return;
  }

  const path = `${rescisaoId}/${tipo}/${Date.now()}_${nomeSeguro(file.name)}`;
  const up = await createClient()
    .storage.from("rescisoes")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (up.error) throw new Error(up.error.message);
  const res = await fetch(`/api/rescisoes/${rescisaoId}/documentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo, path, nome: file.name, tamanho: file.size }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "Erro ao registrar o arquivo.");
}
