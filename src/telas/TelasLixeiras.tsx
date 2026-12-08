import { useCallback, useState } from "react";
import { Alert, Platform, Pressable, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../servicos/supabase";
import {
  atualizarNivel,
  atualizarStatusSolicitacao,
  excluirLixeira,
  listarLixeiras,
  listarSolicitacoes,
  salvarLixeira,
  solicitarColeta,
  type Lixeira,
  type SolicitacaoColeta,
  type StatusColeta,
} from "../servicos/dadosLixeiras";
import { Badge, Button, Card, Field, Page, Progress, RequestState, Txt } from "../componentes/ComponentesComuns";
import { C } from "../tema";
import styles from "../estilos";

const tiposResiduo = ["Orgânico", "Reciclável", "Papel", "Plástico", "Metal", "Vidro", "Rejeito", "Outro"];
const nomesStatus: Record<StatusColeta, string> = {
  solicitada: "Solicitada",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  cancelada: "Cancelada",
};
const situacaoNivel = (nivel: number) => {
  if (nivel >= 90) return "Cheia";
  if (nivel >= 75) return "Próxima da capacidade";
  if (nivel > 0) return "Parcialmente cheia";
  return "Vazia";
};
const erroTexto = (erro: unknown) => erro instanceof Error ? erro.message : "Ocorreu um erro. Tente novamente.";

function confirmar(titulo: string, mensagem: string, acao: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(`${titulo}\n\n${mensagem}`)) acao();
    return;
  }
  Alert.alert(titulo, mensagem, [
    { text: "Cancelar", style: "cancel" },
    { text: "Confirmar", onPress: acao },
  ]);
}

type FormularioLixeira = {
  id?: string;
  nome: string;
  endereco: string;
  ponto_referencia: string;
  capacidade_litros: string;
  tipo_residuo: string;
};

const formularioVazio: FormularioLixeira = {
  nome: "",
  endereco: "",
  ponto_referencia: "",
  capacidade_litros: "",
  tipo_residuo: "Orgânico",
};

export function PainelScreen({ navigation }: { navigation: { navigate: (tela: string) => void } }) {
  const [lixeiras, setLixeiras] = useState<Lixeira[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoColeta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [listaLixeiras, listaSolicitacoes] = await Promise.all([listarLixeiras(), listarSolicitacoes()]);
      setLixeiras(listaLixeiras);
      setSolicitacoes(listaSolicitacoes);
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregar(); }, [carregar]));

  const pendentes = solicitacoes.filter((item) => item.status === "solicitada" || item.status === "em_andamento").length;
  const concluidas = solicitacoes.filter((item) => item.status === "concluida").length;
  const cheias = lixeiras.filter((item) => item.nivel_preenchimento >= 75).length;

  return (
    <Page title="Painel" subtitle="Resumo da simulação de coleta">
      <RequestState loading={carregando} error={erro} empty={!carregando && !erro && !lixeiras.length ? "Cadastre uma lixeira para começar a simulação." : ""} retry={carregar} />
      {!carregando && !erro && (
        <>
          <View style={styles.statsRow}>
            {[["Lixeiras", lixeiras.length], ["Cheias ou próximas", cheias], ["Pendentes", pendentes], ["Concluídas", concluidas]].map(([titulo, valor]) => (
              <Card key={titulo} style={{ flex: 1, minWidth: 145 }}>
                <Txt style={{ color: C.muted, fontSize: 11 }}>{titulo}</Txt>
                <Txt style={{ fontSize: 24, marginTop: 5 }}>{valor}</Txt>
              </Card>
            ))}
          </View>
          {!!lixeiras.length && (
            <>
              <View style={styles.rowBetween}>
                <Txt style={styles.sectionTitle}>Níveis simulados</Txt>
                <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Lixeiras")}>
                  <Txt style={{ color: C.green }}>Ver lixeiras</Txt>
                </Pressable>
              </View>
              {lixeiras.slice(0, 4).map((lixeira) => (
                <Card key={lixeira.id}>
                  <View style={styles.rowBetween}>
                    <Txt style={styles.cardTitle}>{lixeira.nome}</Txt>
                    <Badge label={situacaoNivel(lixeira.nivel_preenchimento)} />
                  </View>
                  <Progress level={lixeira.nivel_preenchimento} color={lixeira.nivel_preenchimento >= 90 ? C.red : C.green} />
                  <Txt style={styles.smallMuted}>{lixeira.nivel_preenchimento}% · nível simulado</Txt>
                </Card>
              ))}
            </>
          )}
        </>
      )}
    </Page>
  );
}

export function LixeirasScreen() {
  const [lixeiras, setLixeiras] = useState<Lixeira[]>([]);
  const [usuarioId, setUsuarioId] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [atualizandoId, setAtualizandoId] = useState("");
  const [erro, setErro] = useState("");
  const [formulario, setFormulario] = useState<FormularioLixeira | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [lista, resultadoUsuario] = await Promise.all([
        listarLixeiras(),
        supabase!.auth.getUser(),
      ]);
      if (resultadoUsuario.error) throw resultadoUsuario.error;
      setLixeiras(lista);
      setUsuarioId(resultadoUsuario.data.user?.id ?? "");
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregar(); }, [carregar]));

  function alterarCampo(campo: keyof FormularioLixeira, valor: string) {
    setFormulario((atual) => atual ? { ...atual, [campo]: valor } : atual);
  }

  async function salvar() {
    if (!formulario) return;
    const capacidade = Number(formulario.capacidade_litros);
    if (!formulario.nome.trim() || !formulario.endereco.trim() || !formulario.tipo_residuo.trim() || !Number.isInteger(capacidade) || capacidade <= 0) {
      setErro("Preencha nome, endereço, tipo de resíduo e uma capacidade válida em litros.");
      return;
    }

    setSalvando(true);
    setErro("");
    try {
      await salvarLixeira(formulario.id ?? null, {
        nome: formulario.nome.trim(),
        endereco: formulario.endereco.trim(),
        ponto_referencia: formulario.ponto_referencia.trim() || null,
        capacidade_litros: capacidade,
        tipo_residuo: formulario.tipo_residuo,
      });
      setFormulario(null);
      await carregar();
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setSalvando(false);
    }
  }

  function editar(lixeira: Lixeira) {
    setErro("");
    setFormulario({
      id: lixeira.id,
      nome: lixeira.nome,
      endereco: lixeira.endereco,
      ponto_referencia: lixeira.ponto_referencia ?? "",
      capacidade_litros: String(lixeira.capacidade_litros),
      tipo_residuo: lixeira.tipo_residuo,
    });
  }

  function remover(lixeira: Lixeira) {
    confirmar("Excluir lixeira?", `A lixeira ${lixeira.nome} e o histórico de solicitações relacionado serão removidos.`, async () => {
      try {
        await excluirLixeira(lixeira.id);
        await carregar();
      } catch (problema) {
        setErro(erroTexto(problema));
      }
    });
  }

  async function mudarNivel(lixeira: Lixeira, variacao: number) {
    setAtualizandoId(lixeira.id);
    setErro("");
    try {
      await atualizarNivel(lixeira.id, lixeira.nivel_preenchimento + variacao);
      await carregar();
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setAtualizandoId("");
    }
  }

  return (
    <Page title="Lixeiras" subtitle={`${lixeiras.length} cadastradas · monitoramento simulado`}>
      <Button title={formulario ? "Fechar formulário" : "Cadastrar lixeira"} onPress={() => {
        setErro("");
        setFormulario(formulario ? null : { ...formularioVazio });
      }} />

      {formulario && (
        <Card>
          <Txt style={styles.cardTitle}>{formulario.id ? "Editar lixeira" : "Nova lixeira"}</Txt>
          <Field label="Nome ou identificação" value={formulario.nome} onChangeText={(valor: string) => alterarCampo("nome", valor)} placeholder="Ex.: Lixeira do pátio" />
          <Field label="Endereço" value={formulario.endereco} onChangeText={(valor: string) => alterarCampo("endereco", valor)} placeholder="Rua, número e bairro" />
          <Field label="Ponto de referência (opcional)" value={formulario.ponto_referencia} onChangeText={(valor: string) => alterarCampo("ponto_referencia", valor)} placeholder="Próximo à entrada" />
          <Field label="Capacidade em litros" value={formulario.capacidade_litros} onChangeText={(valor: string) => alterarCampo("capacidade_litros", valor)} placeholder="240" keyboardType="number-pad" />
          <Txt style={styles.fieldLabel}>Tipo de resíduo</Txt>
          <View style={[styles.filterRow, { flexWrap: "wrap" }]}>
            {tiposResiduo.map((tipo) => (
              <Pressable key={tipo} accessibilityRole="button" onPress={() => alterarCampo("tipo_residuo", tipo)} style={[styles.summaryPill, formulario.tipo_residuo === tipo && { backgroundColor: C.green }]}>
                <Txt style={{ color: formulario.tipo_residuo === tipo ? C.white : C.text, fontSize: 12 }}>{tipo}</Txt>
              </Pressable>
            ))}
          </View>
          <Button title={salvando ? "Salvando…" : "Salvar lixeira"} onPress={salvar} disabled={salvando} />
        </Card>
      )}

      {!!erro && <Txt style={{ color: C.red, marginVertical: 10 }}>{erro}</Txt>}
      <RequestState loading={carregando} error={lixeiras.length ? "" : erro} empty={!carregando && !erro && !lixeiras.length ? "As lixeiras cadastradas aparecerão aqui para todas as contas." : ""} retry={carregar} />

      {lixeiras.map((lixeira) => (
        <Card key={lixeira.id}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Txt style={styles.cardTitle}>{lixeira.nome}</Txt>
              <Txt style={styles.smallMuted}>{lixeira.tipo_residuo} · {lixeira.capacidade_litros} L</Txt>
            </View>
            <Badge label={situacaoNivel(lixeira.nivel_preenchimento)} />
          </View>
          <Txt style={[styles.muted, { marginTop: 8 }]}>{lixeira.endereco}{lixeira.ponto_referencia ? ` · ${lixeira.ponto_referencia}` : ""}</Txt>
          <Txt style={styles.smallMuted}>Cadastrada por {lixeira.responsavel_email}</Txt>
          <Progress level={lixeira.nivel_preenchimento} color={lixeira.nivel_preenchimento >= 90 ? C.red : C.green} />
          <View style={styles.rowBetween}>
            <Txt style={styles.smallMuted}>{lixeira.nivel_preenchimento}% · simulado</Txt>
            <Txt style={styles.smallMuted}>Atualizado {new Date(lixeira.ultima_atualizacao).toLocaleString()}</Txt>
          </View>
          <View style={[styles.filterRow, { marginTop: 12, flexWrap: "wrap" }]}>
            {usuarioId === lixeira.responsavel_id && <Button title="−25%" outline disabled={atualizandoId === lixeira.id || lixeira.nivel_preenchimento === 0} onPress={() => void mudarNivel(lixeira, -25)} />}
            {usuarioId === lixeira.responsavel_id && <Button title={atualizandoId === lixeira.id ? "Salvando…" : "+25%"} outline disabled={atualizandoId === lixeira.id || lixeira.nivel_preenchimento === 100} onPress={() => void mudarNivel(lixeira, 25)} />}
            {usuarioId === lixeira.responsavel_id && <Button title="Editar" outline onPress={() => editar(lixeira)} />}
            <Button title="Solicitar coleta" onPress={() => confirmar("Solicitar coleta", `Criar uma solicitação simulada para ${lixeira.nome}?`, async () => {
              try {
                await solicitarColeta(lixeira.id);
                Alert.alert("Coleta solicitada com sucesso!");
              } catch (problema) {
                setErro(erroTexto(problema));
              }
            })} />
            {usuarioId === lixeira.responsavel_id && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Excluir ${lixeira.nome}`} onPress={() => remover(lixeira)} style={{ padding: 12 }}>
                <Feather name="trash-2" color={C.red} size={18} />
              </Pressable>
            )}
          </View>
        </Card>
      ))}
    </Page>
  );
}

export function ColetasScreen() {
  const [lixeiras, setLixeiras] = useState<Lixeira[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoColeta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [atualizandoId, setAtualizandoId] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [listaLixeiras, listaSolicitacoes] = await Promise.all([listarLixeiras(), listarSolicitacoes()]);
      setLixeiras(listaLixeiras);
      setSolicitacoes(listaSolicitacoes);
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregar(); }, [carregar]));

  async function solicitar(lixeira: Lixeira) {
    try {
      await solicitarColeta(lixeira.id);
      Alert.alert("Coleta solicitada com sucesso!");
      await carregar();
    } catch (problema) {
      setErro(erroTexto(problema));
    }
  }

  async function mudarStatus(item: SolicitacaoColeta, status: StatusColeta) {
    setAtualizandoId(item.id);
    setErro("");
    try {
      await atualizarStatusSolicitacao(item.id, status);
      await carregar();
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setAtualizandoId("");
    }
  }

  return (
    <Page title="Coletas" subtitle="Solicitações e histórico salvos">
      {!!lixeiras.length && (
        <Card>
          <Txt style={styles.cardTitle}>Criar solicitação de demonstração</Txt>
          <Txt style={[styles.muted, { marginVertical: 8 }]}>Escolha uma lixeira. A solicitação será registrada no Supabase.</Txt>
          {lixeiras.map((lixeira) => (
            <Button key={lixeira.id} title={`Solicitar · ${lixeira.nome}`} outline style={{ marginTop: 8 }} onPress={() => confirmar("Solicitar coleta", `Criar uma solicitação para ${lixeira.nome}?`, () => void solicitar(lixeira))} />
          ))}
        </Card>
      )}

      {!!erro && <Txt style={{ color: C.red, marginBottom: 12 }}>{erro}</Txt>}
      <RequestState loading={carregando} error={!solicitacoes.length ? erro : ""} empty={!carregando && !erro && !solicitacoes.length ? "As solicitações e mudanças de status aparecerão aqui." : ""} retry={carregar} />

      {solicitacoes.map((item) => (
        <Card key={item.id}>
          <View style={styles.rowBetween}>
            <Txt style={styles.cardTitle}>{item.lixeira?.nome ?? "Lixeira"}</Txt>
            <Badge label={nomesStatus[item.status]} />
          </View>
          <Txt style={styles.smallMuted}>{new Date(item.data_solicitacao).toLocaleString()}</Txt>
          {!!item.lixeira?.endereco && <Txt style={styles.muted}>{item.lixeira.endereco}</Txt>}
          <View style={[styles.filterRow, { marginTop: 10 }]}>
            {item.status === "solicitada" && <Button title="Iniciar" outline disabled={atualizandoId === item.id} onPress={() => void mudarStatus(item, "em_andamento")} />}
            {item.status === "em_andamento" && <Button title="Concluir" disabled={atualizandoId === item.id} onPress={() => void mudarStatus(item, "concluida")} />}
            {(item.status === "solicitada" || item.status === "em_andamento") && <Button title="Cancelar" outline disabled={atualizandoId === item.id} onPress={() => confirmar("Cancelar solicitação?", "A solicitação permanecerá no histórico como cancelada.", () => void mudarStatus(item, "cancelada"))} />}
            {item.status === "concluida" && <Txt style={styles.smallMuted}>{item.data_conclusao ? `Concluída em ${new Date(item.data_conclusao).toLocaleString()}` : "Concluída"}</Txt>}
          </View>
        </Card>
      ))}
    </Page>
  );
}

export function PerfilScreen() {
  const [email, setEmail] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [lixeiras, setLixeiras] = useState<Lixeira[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoColeta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [{ data: { user }, error: erroUsuario }, listaLixeiras, listaSolicitacoes] = await Promise.all([
        supabase!.auth.getUser(), listarLixeiras(), listarSolicitacoes(),
      ]);
      if (erroUsuario) throw erroUsuario;
      setEmail(user?.email ?? "");
      setUsuarioId(user?.id ?? "");
      setLixeiras(listaLixeiras);
      setSolicitacoes(listaSolicitacoes);
    } catch (problema) {
      setErro(erroTexto(problema));
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregar(); }, [carregar]));

  async function sair() {
    const { error } = await supabase!.auth.signOut();
    if (error) setErro(error.message);
  }

  return (
    <Page title="Perfil" subtitle="Conta e atividades da simulação">
      <Card>
        <Txt style={styles.smallMuted}>Conta autenticada</Txt>
        <Txt style={[styles.cardTitle, { marginTop: 6 }]}>{email}</Txt>
      </Card>
      <Txt style={styles.sectionTitle}>Lixeiras associadas</Txt>
      {lixeiras.filter((lixeira) => lixeira.responsavel_id === usuarioId).map((lixeira) => (
        <Card key={lixeira.id}>
          <Txt style={styles.cardTitle}>{lixeira.nome}</Txt>
          <Txt style={styles.smallMuted}>{lixeira.endereco} · {lixeira.nivel_preenchimento}% simulado</Txt>
        </Card>
      ))}
      {!lixeiras.some((lixeira) => lixeira.responsavel_id === usuarioId) && !carregando && <Txt style={styles.muted}>Nenhuma lixeira associada.</Txt>}
      <Txt style={styles.sectionTitle}>Histórico de solicitações</Txt>
      {solicitacoes.filter((item) => item.usuario_id === usuarioId).map((item) => (
        <Card key={item.id}>
          <View style={styles.rowBetween}>
            <Txt style={styles.cardTitle}>{item.lixeira?.nome ?? "Lixeira"}</Txt>
            <Badge label={nomesStatus[item.status]} />
          </View>
          <Txt style={styles.smallMuted}>{new Date(item.data_solicitacao).toLocaleString()}</Txt>
        </Card>
      ))}
      {!solicitacoes.some((item) => item.usuario_id === usuarioId) && !carregando && <Txt style={styles.muted}>Nenhuma solicitação feita por esta conta.</Txt>}
      {!!erro && <Txt style={{ color: C.red }}>{erro}</Txt>}
      {carregando && <RequestState loading error="" empty="" retry={carregar} />}
      <Button title="Sair da conta" outline onPress={() => void sair()} />
    </Page>
  );
}
