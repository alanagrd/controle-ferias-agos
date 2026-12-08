import * as mupdf from "mupdf";

/**
 * Salva um PDF do mupdf no menor tamanho seguro.
 *
 * Os PDFs do Bitti embutem as fontes TrueType INTEIRAS (Arial, Courier New…)
 * em cada arquivo, o que dá ~1,8 MB mesmo para uma página. Aqui fazemos o
 * mesmo que a skill `reduz-ds-pdf`: subset das fontes (mantém só os glifos
 * usados) + limpeza e recompressão. Resultado típico: 1,8 MB → 50–150 KB.
 *
 * Verificação: o arquivo reduzido precisa ter o mesmo nº de páginas e o mesmo
 * texto (ignorando espaços) que a versão sem redução. Se algo falhar, ou se o
 * arquivo não diminuir, devolvemos a versão só recomprimida (comportamento
 * antigo) — nunca perdemos conteúdo.
 *
 * Atenção: altera `doc` (subset de fontes). Chamar como último passo.
 */
export function salvarPdfReduzido(doc: mupdf.PDFDocument): {
  bytes: Uint8Array;
  reduzido: boolean;
} {
  // Versão de referência: o que o sistema já gravava antes.
  const base = copiar(doc.saveToBuffer("compress"));

  try {
    doc.subsetFonts();
    const menor = copiar(doc.saveToBuffer("garbage=deduplicate,compress,clean"));
    if (menor.length < base.length && mesmoConteudo(base, menor)) {
      return { bytes: menor, reduzido: true };
    }
  } catch {
    // qualquer falha na redução: fica com a versão de referência
  }
  return { bytes: base, reduzido: false };
}

/** Copia para fora da heap do WASM (o upload é assíncrono). */
function copiar(buf: mupdf.Buffer): Uint8Array {
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  return out;
}

function mesmoConteudo(a: Uint8Array, b: Uint8Array): boolean {
  const da = mupdf.PDFDocument.openDocument(a, "application/pdf");
  const db = mupdf.PDFDocument.openDocument(b, "application/pdf");
  try {
    const n = da.countPages();
    if (db.countPages() !== n) return false;
    for (let i = 0; i < n; i++) {
      if (textoPagina(da, i) !== textoPagina(db, i)) return false;
    }
    return true;
  } finally {
    da.destroy();
    db.destroy();
  }
}

function textoPagina(doc: mupdf.Document, i: number): string {
  const page = doc.loadPage(i);
  const st = page.toStructuredText("preserve-whitespace");
  const txt = st.asText().replace(/\s+/g, " ").trim();
  st.destroy();
  page.destroy();
  return txt;
}
