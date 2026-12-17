import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { RescisaoRow } from "@/lib/rescisoes/regras";
import SolicitacaoForm from "../../solicitacao-form";

export const dynamic = "force-dynamic";

export default async function EditarRescisaoPage(props: PageProps<"/rescisoes/[id]/editar">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.from("rescisoes").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  if (!["analise_rh", "pendencia_obra", "documentos_obra", "aguardando_abandono"].includes(data.etapa)) redirect(`/rescisoes/${id}`);
  return <SolicitacaoForm editar={data as RescisaoRow} />;
}
