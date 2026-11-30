import { useCallback, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import { C, tones } from "../tema";
import { Txt, Card, Badge, Progress, Button, Page, Chart, RequestState } from "../componentes/ComponentesComuns";
import { criarTarefa, listarAlertas, listarColetores, listarHistorico, listarTarefas, atualizarTarefa } from "../servicos/dados";
import styles from "../estilos";

const rotulosTarefa = { pendente: "Pendente", em_andamento: "Em andamento", concluida: "Concluída" };

export function AlertsScreen({ navigation }) {
  const [alertas, setAlertas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [registros, coletores] = await Promise.all([listarAlertas(), listarColetores()]);
      const ativos = registros.filter((item) => item.status === "aberto");
      const offline = coletores.filter((item) => item.estado === "offline").map((coletor) => ({
        id: "offline-" + coletor.id,
        coletor_id: coletor.id,
        tipo: "offline",
        status: "aberto",
        aberto_em: coletor.atualizado_em,
        coletores: { nome: coletor.nome },
      }));
      setAlertas([...offline, ...ativos]);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    carregar();
    const intervalo = setInterval(carregar, 30000);
    return () => clearInterval(intervalo);
  }, [carregar]));

  return (
    <Page title="Alertas" subtitle={alertas.length + " ocorrências ativas"}>
      <RequestState loading={carregando} error={erro}
        empty={!alertas.length && !carregando ? "Os alertas surgirão quando uma leitura cruzar os limites configurados." : ""}
        retry={carregar} />
      {alertas.map((alerta) => (
        <Card key={alerta.id}>
          <Pressable style={({ pressed }) => [styles.rowBetween, pressed && styles.pressed]}
            onPress={() => navigation.navigate("Inicio", { screen: "Detail", params: { collector: { id: alerta.coletor_id, nome: alerta.coletores?.nome } } })}>
            <View style={styles.inline}>
              <Feather name="alert-circle" size={18} color={alerta.tipo === "offline" ? C.gray : C.red} />
              <Txt style={styles.cardTitle}>{alerta.coletores?.nome || "Coletor"}</Txt>
            </View>
            <Txt style={styles.smallMuted}>{alerta.aberto_em ? new Date(alerta.aberto_em).toLocaleString() : ""}</Txt>
          </Pressable>
          <Txt style={styles.alertMessage}>
            {alerta.tipo === "nivel_coleta" ? "Limite de coleta atingido" : alerta.tipo === "nivel_atencao" ? "Limite de atenção atingido" : alerta.tipo === "sensor" ? "Falha no sensor" : "Sem comunicação"}
          </Txt>
          <View style={styles.rowBetween}>
            <Badge label={alerta.tipo === "nivel_coleta" ? "Cheio" : alerta.tipo === "nivel_atencao" ? "Atenção" : alerta.tipo === "sensor" ? "Falha no sensor" : "Offline"} />
            {alerta.tipo === "nivel_coleta" && <Button title="Ver coletas" style={{ paddingHorizontal: 18 }} onPress={() => navigation.navigate("Coletas", { collector: { id: alerta.coletor_id } })} />}
          </View>
        </Card>
      ))}
    </Page>
  );
}

export function CollectionsScreen({ navigation, route }) {
  const [coletores, setColetores] = useState([]);
  const [tarefas, setTarefas] = useState([]);
  const [selecionado, setSelecionado] = useState(route.params?.collector?.id || "");
  const [responsavel, setResponsavel] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [tarefaEmAtualizacao, setTarefaEmAtualizacao] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [listaColetores, listaTarefas] = await Promise.all([listarColetores(), listarTarefas()]);
      setColetores(listaColetores);
      setTarefas(listaTarefas);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  async function solicitar() {
    if (!selecionado || salvando || selecaoOcupada) return;
    setSalvando(true);
    setErro("");
    try {
      await criarTarefa(selecionado, responsavel);
      setResponsavel("");
      await carregar();
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setSalvando(false);
    }
  }

  async function avancar(tarefa) {
    if (tarefaEmAtualizacao) return;
    setTarefaEmAtualizacao(tarefa.id);
    setErro("");
    try {
      await atualizarTarefa(tarefa.id, tarefa.status === "pendente" ? "em_andamento" : "concluida");
      await carregar();
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setTarefaEmAtualizacao("");
    }
  }

  const contagens = ["pendente", "em_andamento", "concluida"].map((estado) =>
    tarefas.filter((tarefa) => tarefa.status === estado).length
  );
  const coletorComTarefaAtiva = (coletorId) =>
    tarefas.some((tarefa) => tarefa.coletor_id === coletorId && tarefa.status !== "concluida");
  const selecaoOcupada = selecionado && coletorComTarefaAtiva(selecionado);

  return (
    <Page title="Coletas" subtitle="Abertura e andamento das tarefas">
      <View style={styles.summaryRow}>
        {["Pendentes", "Em andamento", "Concluídas"].map((nome, index) => (
          <View key={nome} style={[styles.summaryPill, index === 0 && { backgroundColor: C.green }]}>
            <Txt style={{ fontSize: 10, color: index === 0 ? C.white : C.muted }}>{nome} {contagens[index]}</Txt>
          </View>
        ))}
      </View>

      <Card>
        <Txt style={styles.cardTitle}>Nova solicitação</Txt>
        <Txt style={[styles.muted, { marginVertical: 10 }]}>Escolha o coletor e informe quem ficará responsável.</Txt>
        <View style={styles.filterRow}>
          {coletores.map((coletor) => (
            <Pressable key={coletor.id} disabled={coletorComTarefaAtiva(coletor.id)} onPress={() => setSelecionado(coletor.id)}
              style={[styles.summaryPill, selecionado === coletor.id && { backgroundColor: C.green }, coletorComTarefaAtiva(coletor.id) && { opacity: 0.55 }]}>
              <Txt style={{ color: selecionado === coletor.id ? C.white : C.text, fontSize: 12 }}>{coletor.nome}{coletorComTarefaAtiva(coletor.id) ? " · ativa" : ""}</Txt>
            </Pressable>
          ))}
        </View>
        <TextInput value={responsavel} onChangeText={setResponsavel} placeholder="Responsável pela coleta"
          placeholderTextColor={C.muted} style={styles.input} />
        {selecaoOcupada && <Txt style={[styles.smallMuted, { marginBottom: 10 }]}>Este coletor já tem uma tarefa ativa.</Txt>}
        <Button title={salvando ? "Salvando" : "Solicitar coleta"} onPress={solicitar} disabled={!selecionado || !!selecaoOcupada || salvando} />
      </Card>

      <RequestState loading={carregando} error={erro}
        empty={!tarefas.length && !carregando ? "As solicitações registradas aparecerão aqui." : ""}
        retry={carregar} />
      {tarefas.map((tarefa) => (
        <Card key={tarefa.id}>
          <Pressable style={styles.rowBetween}
            onPress={() => navigation.navigate("Inicio", { screen: "Detail", params: { collector: { id: tarefa.coletor_id, nome: tarefa.coletores?.nome } } })}>
            <Txt style={styles.cardTitle}>{tarefa.coletores?.nome || "Coletor"}</Txt>
            <Badge label={rotulosTarefa[tarefa.status] || tarefa.status} />
          </Pressable>
          <Progress level={tarefa.coletores?.percentual_atual ?? null} color={tones[tarefa.coletores?.estado]?.[0] || C.gray} />
          <View style={styles.rowBetween}>
            <Txt style={{ fontSize: 13 }}>{tarefa.responsavel || "Sem responsável"}</Txt>
            <Txt style={styles.smallMuted}>{new Date(tarefa.criada_em).toLocaleString()}</Txt>
          </View>
          {tarefa.status === "em_andamento" && <Txt style={[styles.smallMuted, { marginTop: 8 }]}>
            Nível ao iniciar: {tarefa.percentual_inicio == null ? "sem leitura" : tarefa.percentual_inicio + "%"} · atual: {tarefa.coletores?.percentual_atual == null ? "sem leitura" : tarefa.coletores.percentual_atual + "%"}. Uma nova leitura menor que o nível inicial é necessária para concluir.
          </Txt>}
          {!!tarefa.criador?.nome && <Txt style={styles.smallMuted}>Solicitada por {tarefa.criador.nome}</Txt>}
          {!!tarefa.iniciada_em && <Txt style={styles.smallMuted}>Iniciada {new Date(tarefa.iniciada_em).toLocaleString()}{tarefa.executor_inicio?.nome ? " · " + tarefa.executor_inicio.nome : ""}</Txt>}
          {!!tarefa.concluida_em && <Txt style={styles.smallMuted}>Concluída {new Date(tarefa.concluida_em).toLocaleString()}{tarefa.executor_fim?.nome ? " · " + tarefa.executor_fim.nome : ""}</Txt>}
          {tarefa.status !== "concluida" && (
            <Button title={tarefaEmAtualizacao === tarefa.id ? "Salvando" : tarefa.status === "pendente" ? "Iniciar coleta" : "Concluir coleta"}
              outline={tarefa.status === "em_andamento"} style={{ marginTop: 12 }} disabled={!!tarefaEmAtualizacao}
              onPress={() => avancar(tarefa)} />
          )}
        </Card>
      ))}
    </Page>
  );
}

export function HistoryScreen({ navigation }) {
  const [registros, setRegistros] = useState([]);
  const [filtro, setFiltro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      setRegistros(await listarHistorico(filtro));
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, [filtro]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  const valores = registros.map((item) => item.percentual).filter((valor) => valor != null).reverse();

  return (
    <Page title="Histórico" subtitle="Leituras registradas" onSettings={() => navigation.navigate("Settings")}>
      <View style={styles.inputContainer}>
        <Feather name="search" size={15} color={C.muted} />
        <TextInput value={filtro} onChangeText={setFiltro} placeholder="Buscar por coletor"
          placeholderTextColor={C.muted} style={styles.input} onSubmitEditing={carregar} />
      </View>
      <Chart title="Evolução do preenchimento" values={valores} />
      <Txt style={styles.sectionTitle}>Registros recentes</Txt>
      <RequestState loading={carregando} error={erro}
        empty={!registros.length && !carregando ? "As leituras recebidas aparecerão aqui." : ""}
        retry={carregar} />
      {registros.map((item) => (
        <Pressable key={item.id} onPress={() => navigation.navigate("Inicio", { screen: "Detail", params: { collector: { id: item.coletores?.id, nome: item.coletores?.nome } } })}>
          <Card>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Txt style={{ fontSize: 13 }}>{item.coletores?.nome || "Coletor"}</Txt>
                <Txt style={[styles.smallMuted, { marginTop: 5 }]}>{new Date(item.recebido_em).toLocaleString()}</Txt>
                <Txt style={styles.smallMuted}>{item.qualidade}</Txt>
              </View>
              <View style={{ alignItems: "flex-end", gap: 5 }}>
                <Txt style={{ fontSize: 13 }}>{item.percentual == null ? "—" : item.percentual + "%"}</Txt>
              </View>
            </View>
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}

