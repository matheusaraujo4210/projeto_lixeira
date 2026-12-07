import { supabase } from "./supabase";

function db() {
  if (!supabase) throw new Error("Configure a conexão com o Supabase para continuar.");
  return supabase;
}

export async function listarLixeiras() {
  const { data, error } = await db().from("lixeiras").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function salvarLixeira(id: string | null, values: {
  nome: string; endereco: string; ponto_referencia: string | null; capacidade_litros: number; tipo_residuo: string;
}) {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user?.email) throw new Error("Não foi possível identificar a conta autenticada.");
  const payload = { ...values, responsavel_id: user.id, responsavel_email: user.email, updated_at: new Date().toISOString() };
  const result = id
    ? await client.from("lixeiras").update(payload).eq("id", id)
    : await client.from("lixeiras").insert(payload);
  if (result.error) throw result.error;
}

export async function excluirLixeira(id: string) {
  const { error } = await db().from("lixeiras").delete().eq("id", id);
  if (error) throw error;
}

export async function atualizarNivel(id: string, nivel: number) {
  const { error } = await db().rpc("atualizar_lixeira_simulada", { p_lixeira_id: id, p_nivel: nivel });
  if (error) throw error;
}

export async function listarSolicitacoes() {
  const { data, error } = await db().from("solicitacoes_coleta")
    .select("*, lixeiras(id,nome,endereco,tipo_residuo,nivel_preenchimento)")
    .order("data_solicitacao", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function solicitarColeta(lixeiraId: string) {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Entre na conta para solicitar coleta.");
  const { error } = await client.from("solicitacoes_coleta").insert({ lixeira_id: lixeiraId, usuario_id: user.id });
  if (error) throw error;
}

export async function atualizarStatusSolicitacao(id: string, status: string) {
  const { error } = await db().from("solicitacoes_coleta").update({
    status,
    ...(status === "concluida" ? { data_conclusao: new Date().toISOString() } : {}),
  }).eq("id", id);
  if (error) throw error;
}
