import { createClient } from "@/lib/supabase/server";
import type { RescisaoRow } from "@/lib/rescisoes/regras";
import PainelClient, { type LinhaPainel } from "./painel-client";

export const dynamic = "force-dynamic";

export default async function RescisoesPage() {
  const supabase = await createClient();

  const [{ data: rescisoes }, { data: docs }] = await Promise.all([
    supabase
      .from("rescisoes")
      .select(
        "id, func_nome, func_codigo, func_obra, func_cargo, func_admissao, tipo, etapa, data_desligamento, prazo_pagamento, prazo_conferencia, solicitante_nome, origem, data_telegrama, zerada, criado_em, concluida_em, atualizado_em"
      )
      .order("criado_em", { ascending: false })
      .limit(1000),
    supabase.from("rescisao_documentos").select("rescisao_id, tipo").eq("ativo", true).limit(10000),
  ]);

  const porRescisao = new Map<string, string[]>();
  for (const d of docs ?? []) {
    const arr = porRescisao.get(d.rescisao_id) ?? [];
    arr.push(d.tipo);
    porRescisao.set(d.rescisao_id, arr);
  }

  const linhas: LinhaPainel[] = ((rescisoes ?? []) as RescisaoRow[]).map((r) => ({
    ...r,
    docs: porRescisao.get(r.id) ?? [],
  }));

  return <PainelClient linhas={linhas} concluidasSemana={concluidasNaSemana(linhas)} />;
}

function concluidasNaSemana(linhas: LinhaPainel[]): number {
  const limite = Date.now() - 7 * 86400000;
  return linhas.filter(
    (r) => r.etapa === "concluida" && r.concluida_em && new Date(r.concluida_em).getTime() > limite
  ).length;
}
