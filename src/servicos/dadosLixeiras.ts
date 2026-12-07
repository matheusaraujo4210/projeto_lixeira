import { supabase } from "./supabase";

export type Lixeira = {
  id: string;
  nome: string;
  endereco: string;
  ponto_referencia: string | null;
  capacidade_litros: number;
  tipo_residuo: string;
  responsavel_id: string;
  responsavel_email: string;
  nivel_preenchimento: number;
  ultima_atualizacao: string;
  created_at: string;
  updated_at: string;
};

export type StatusColeta = "solicitada" | "em_andamento" | "concluida" | "cancelada";

export type SolicitacaoColeta = {
  id: string;
  lixeira_id: string;
  usuario_id: string;
  status: StatusColeta;
  data_solicitacao: string;
  data_conclusao: string | null;
  lixeira?: Pick<Lixeira, "id" | "nome" | "endereco" | "tipo_residuo" | "nivel_preenchimento">;
};

export type DadosLixeira = Pick<Lixeira, "nome" | "endereco" | "ponto_referencia" | "capacidade_litros" | "tipo_residuo">;

function banco() {
  if (!supabase) throw new Error("Configure a conexão com o Supabase para continuar.");
  return supabase;
}

export async function listarLixeiras(): Promise<Lixeira[]> {
  const { data, error } = await banco()
    .from("lixeiras_simuladas")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Lixeira[];
}

export async function salvarLixeira(id: string | null, valores: DadosLixeira) {
  const cliente = banco();
  const { data: { user }, error: erroUsuario } = await cliente.auth.getUser();
  if (erroUsuario) throw erroUsuario;
  if (!user?.email) throw new Error("Não foi possível identificar a conta autenticada.");

  const registro = {
    ...valores,
    responsavel_id: user.id,
    responsavel_email: user.email,
    updated_at: new Date().toISOString(),
  };
  const resultado = id
    ? await cliente.from("lixeiras_simuladas").update(registro).eq("id", id)
    : await cliente.from("lixeiras_simuladas").insert(registro);
  if (resultado.error) throw resultado.error;
}

export async function excluirLixeira(id: string) {
  const { error } = await banco().from("lixeiras_simuladas").delete().eq("id", id);
  if (error) throw error;
}

export async function atualizarNivel(id: string, nivel: number) {
  const { error } = await banco().from("lixeiras_simuladas").update({
    nivel_preenchimento: Math.max(0, Math.min(100, nivel)),
    ultima_atualizacao: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", id);
  if (error) throw error;
}

export async function listarSolicitacoes(): Promise<SolicitacaoColeta[]> {
  const { data, error } = await banco().from("solicitacoes_coleta_simuladas")
    .select("*, lixeira:lixeiras_simuladas(id,nome,endereco,tipo_residuo,nivel_preenchimento)")
    .order("data_solicitacao", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SolicitacaoColeta[];
}

export async function solicitarColeta(lixeiraId: string) {
  const cliente = banco();
  const { data: { user }, error: erroUsuario } = await cliente.auth.getUser();
  if (erroUsuario) throw erroUsuario;
  if (!user) throw new Error("Entre na conta para solicitar coleta.");

  const { error } = await cliente.from("solicitacoes_coleta_simuladas").insert({
    lixeira_id: lixeiraId,
    usuario_id: user.id,
  });
  if (error) throw error;
}

export async function atualizarStatusSolicitacao(id: string, status: StatusColeta) {
  const valores = {
    status,
    data_conclusao: status === "concluida" ? new Date().toISOString() : null,
  };
  const { error } = await banco().from("solicitacoes_coleta_simuladas").update(valores).eq("id", id);
  if (error) throw error;
}
