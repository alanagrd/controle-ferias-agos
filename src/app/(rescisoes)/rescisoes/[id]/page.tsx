import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import { acoesDisponiveis } from "@/lib/rescisoes/servidor";
import type { DocumentoRow, EventoRow, RescisaoRow } from "@/lib/rescisoes/regras";
import DetalheClient from "./detalhe-client";

export const dynamic = "force-dynamic";

export default async function RescisaoDetalhePage(props: PageProps<"/rescisoes/[id]">) {
  const { id } = await props.params;
  const s = (await getSessaoRescisao())!;
  const supabase = await createClient();

  const [{ data: r }, { data: docs }, { data: eventos }, { data: cfg }] = await Promise.all([
    supabase.from("rescisoes").select("*").eq("id", id).maybeSingle(),
    supabase.from("rescisao_documentos").select("*").eq("rescisao_id", id).order("criado_em", { ascending: false }),
    supabase.from("rescisao_eventos").select("*").eq("rescisao_id", id).order("criado_em", { ascending: false }),
    supabase
      .from("rescisao_config")
      .select("empregador_razao_social, empregador_cnpj, empregador_endereco, empregador_cidade")
      .eq("id", 1)
      .maybeSingle(),
  ]);
  if (!r) notFound();
  const resc = r as RescisaoRow;

  return (
    <DetalheClient
      r={resc}
      docs={(docs ?? []) as DocumentoRow[]}
      eventos={(eventos ?? []) as EventoRow[]}
      papel={s.papel}
      userId={s.userId}
      acoes={acoesDisponiveis(resc.etapa, s.papel)}
      empregador={{
        razao_social: cfg?.empregador_razao_social ?? null,
        cnpj: cfg?.empregador_cnpj ?? null,
        endereco: cfg?.empregador_endereco ?? null,
        cidade: cfg?.empregador_cidade ?? null,
      }}
    />
  );
}
