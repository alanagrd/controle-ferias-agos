import { redirect } from "next/navigation";
import { getSessaoRescisao } from "@/lib/rescisoes/sessao";
import TrocarSenhaForm from "./trocar-senha-form";

export const dynamic = "force-dynamic";

/** Troca de senha de quem usa o portal (RH e usuários de obra). Usuário de
 *  obra com senha provisória é mandado para cá até criar a própria. */
export default async function ContaSenhaPage() {
  const s = await getSessaoRescisao();
  if (!s) redirect("/colaborador/holerites"); // colaborador tem a tela dele
  return (
    <TrocarSenhaForm
      obrigatorio={s.trocarSenha}
      email={s.email}
      destino={s.papel === "obra" ? "/rescisoes" : "/dashboard"}
    />
  );
}
