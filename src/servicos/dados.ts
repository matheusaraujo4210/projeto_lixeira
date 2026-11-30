import { supabase } from "./supabase";

function cliente() {
  if (!supabase) throw new Error("Conexão com o banco não configurada.");
  return supabase;
}

function verificarErro(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function listarColetores() {
  const { data, error } = await cliente()
    .from("estado_atual_coletores")
    .select("*")
    .order("nome");
  verificarErro(error);
  return data ?? [];
}

export async function listarLeituras(coletorId: string) {
  const { data, error } = await cliente()
    .from("leituras")
    .select("id, percentual, recebido_em, qualidade")
    .eq("coletor_id", coletorId)
    .order("recebido_em", { ascending: false })
    .limit(24);
  verificarErro(error);
  return (data ?? []).reverse();
}

export async function listarComandosColetor(coletorId: string) {
  const { error: erroExpiracao } = await cliente().rpc("expirar_comandos_sinalizacao", {
    p_coletor_id: coletorId,
  });
  verificarErro(erroExpiracao);
  const { data, error } = await cliente()
    .from("comandos")
    .select("id, comando, parametros, status, retorno, criado_em, expira_em, respondido_em")
    .eq("coletor_id", coletorId)
    .order("criado_em", { ascending: false })
    .limit(10);
  verificarErro(error);
  return data ?? [];
}

export async function solicitarComandoSinalizacao(coletorId: string, comando: "acionar" | "silenciar") {
  const { data, error } = await cliente().rpc("solicitar_comando_sinalizacao", {
    p_coletor_id: coletorId,
    p_comando: comando,
    p_duracao_s: comando === "acionar" ? 5 : 0,
  });
  verificarErro(error);
  return data as string;
}

export async function cancelarComandoSinalizacao(comandoId: string) {
  const { error } = await cliente().rpc("cancelar_comando_sinalizacao", {
    p_comando_id: comandoId,
  });
  verificarErro(error);
}

export async function listarHistorico(filtro = "") {
  let consulta = cliente()
    .from("leituras")
    .select("id, percentual, qualidade, recebido_em, coletores!inner(id, codigo, nome)")
    .order("recebido_em", { ascending: false })
    .limit(100);
  if (filtro.trim()) consulta = consulta.ilike("coletores.nome", `%${filtro.trim()}%`);
  const { data, error } = await consulta;
  verificarErro(error);
  return data ?? [];
}

export async function listarAlertas() {
  const { data, error } = await cliente()
    .from("alertas")
    .select("id, coletor_id, tipo, status, aberto_em, resolvido_em, coletores(nome)")
    .order("aberto_em", { ascending: false })
    .limit(100);
  verificarErro(error);
  return data ?? [];
}

export async function listarTarefas() {
  const { data, error } = await cliente()
    .from("tarefas_coleta")
    .select("*, coletores(nome), criador:perfis!tarefas_coleta_criada_por_fkey(nome), executor_inicio:perfis!tarefas_coleta_iniciada_por_fkey(nome), executor_fim:perfis!tarefas_coleta_concluida_por_fkey(nome)")
    .order("criada_em", { ascending: false })
    .limit(100);
  verificarErro(error);
  const atuais = await listarColetores();
  return (data ?? []).map((tarefa) => ({
    ...tarefa,
    coletores: {
      ...tarefa.coletores,
      ...atuais.find((coletor) => coletor.id === tarefa.coletor_id),
    },
  }));
}

export async function criarTarefa(coletorId: string, responsavel: string) {
  const { data: usuario } = await cliente().auth.getUser();
  const { error } = await cliente().from("tarefas_coleta").insert({
    coletor_id: coletorId,
    responsavel: responsavel.trim() || null,
    criada_por: usuario.user?.id ?? null,
  });
  verificarErro(error);
}

export async function atualizarTarefa(id: string, status: "em_andamento" | "concluida") {
  const { error } = await cliente()
    .from("tarefas_coleta")
    .update({ status })
    .eq("id", id);
  verificarErro(error);
}

export async function buscarPerfilAtual() {
  const { data: sessao, error: erroSessao } = await cliente().auth.getUser();
  verificarErro(erroSessao);
  if (!sessao.user) return null;
  const { data, error } = await cliente()
    .from("perfis")
    .select("nome, perfil")
    .eq("id", sessao.user.id)
    .single();
  verificarErro(error);
  return { ...data, email: sessao.user.email };
}

export async function salvarConfiguracaoColetor(
  id: string,
  valores: { altura_util_cm: number; limite_atencao_pct: number; limite_coleta_pct: number }
) {
  const { error } = await cliente()
    .from("coletores")
    .update(valores)
    .eq("id", id);
  verificarErro(error);
}

export async function cadastrarColetor(valores: {
  codigo: string;
  nome: string;
  codigoDispositivo: string;
  sensorCodigo: string;
  unidade: string;
  setor: string;
  referencia: string;
  alturaUtilCm: number;
  limiteAtencaoPct: number;
  limiteColetaPct: number;
}) {
  const { error } = await cliente().rpc("cadastrar_coletor", {
    p_codigo: valores.codigo.trim(),
    p_nome: valores.nome.trim(),
    p_codigo_dispositivo: valores.codigoDispositivo.trim() || null,
    p_sensor_codigo: valores.sensorCodigo.trim(),
    p_unidade: valores.unidade.trim(),
    p_setor: valores.setor.trim(),
    p_referencia: valores.referencia.trim(),
    p_altura_util_cm: valores.alturaUtilCm,
    p_limite_atencao_pct: valores.limiteAtencaoPct,
    p_limite_coleta_pct: valores.limiteColetaPct,
  });
  verificarErro(error);
}

