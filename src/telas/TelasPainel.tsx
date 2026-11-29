import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import { C, tones } from "../tema";
import { Txt, Card, Badge, Progress, Page, Chart, Button, RequestState } from "../componentes/ComponentesComuns";
import { listarColetores, listarLeituras } from "../servicos/dados";
import { supabase } from "../servicos/supabase";
import styles from "../estilos";

const rotulos = { normal: "Normal", atencao: "Atenção", cheio: "Cheio", offline: "Offline", falha: "Falha no sensor", obstruido: "Sensor obstruído" };

export function OverviewScreen({ navigation }) {
  const [coletores, setColetores] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      setColetores(await listarColetores());
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    carregar();
    const intervalo = setInterval(carregar, 30000);
    const canal = supabase?.channel("leituras-painel")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leituras" }, carregar)
      .subscribe();
    return () => {
      clearInterval(intervalo);
      if (canal && supabase) supabase.removeChannel(canal);
    };
  }, [carregar]));

  const resumo = [["normal", "Normais"], ["atencao", "Atenção"], ["cheio", "Cheios"], ["offline", "Offline"]]
    .map(([estado, nome]) => ({ estado, nome, total: coletores.filter((item) => item.estado === estado).length }));
  const prioridade = { cheio: 0, offline: 1, falha: 2, obstruido: 3, atencao: 4, normal: 5 };
  const ordenados = [...coletores].sort((a, b) => prioridade[a.estado] - prioridade[b.estado]);
  const destaque = ordenados.find((item) => item.estado !== "normal");

  return (
    <Page title="Visão geral" subtitle={coletores.length + " coletores acompanhados"}>
      {destaque && (
        <Pressable style={({ pressed }) => [styles.priorityCard, pressed && styles.pressed]}
          onPress={() => navigation.navigate("Detail", { collector: destaque })}
          accessibilityRole="button" accessibilityLabel={"Ver " + destaque.nome}>
          <View style={styles.priorityTop}>
            <View style={styles.priorityIcon}>
              <Feather name={destaque.estado === "offline" ? "wifi-off" : "alert-triangle"} size={17} color={C.white} />
            </View>
            <Txt style={styles.priorityEyebrow}>Precisa de atenção</Txt>
            <View style={styles.priorityTicks} accessible={false}>
              <View style={styles.priorityTickShort} /><View style={styles.priorityTickMedium} /><View style={styles.priorityTickTall} />
            </View>
          </View>
          <Txt style={styles.priorityTitle}>{destaque.nome}</Txt>
          <Txt style={styles.priorityDetail}>
            {destaque.estado === "offline" ? "Sem comunicação desde " + new Date(destaque.atualizado_em).toLocaleString() : rotulos[destaque.estado] + " · " + (destaque.percentual_atual ?? "—") + "%"}
          </Txt>
          <Txt style={styles.priorityAction}>Ver detalhes ›</Txt>
        </Pressable>
      )}

      <RequestState loading={carregando} error={erro}
        empty={!coletores.length && !carregando ? "Os coletores cadastrados no Supabase aparecerão aqui." : ""}
        retry={carregar} />

      {!!coletores.length && <>
        <Txt style={styles.sectionTitle}>Estado dos coletores</Txt>
        <View style={styles.statsRow}>
          {resumo.map(({ estado, nome, total }) => (
            <View key={estado} style={[styles.statCard, { backgroundColor: tones[estado][1] }]}>
              <View style={[styles.dot, { backgroundColor: tones[estado][0] }]} />
              <Txt style={{ fontSize: 20 }}>{total}</Txt>
              <Txt style={{ fontSize: 10, color: C.muted }}>{nome}</Txt>
            </View>
          ))}
        </View>
        <Txt style={styles.sectionTitle}>Todos os coletores</Txt>
        {ordenados.map((coletor) => (
          <Pressable key={coletor.id} style={({ pressed }) => pressed && styles.pressed}
            onPress={() => navigation.navigate("Detail", { collector: coletor })}
            accessibilityRole="button" accessibilityLabel={"Ver " + coletor.nome}>
            <Card>
              <View style={styles.rowBetween}>
                <Txt style={styles.cardTitle}>{coletor.nome}</Txt>
                <Badge label={rotulos[coletor.estado] || coletor.estado} />
              </View>
              <Progress level={coletor.percentual_atual} color={tones[coletor.estado]?.[0] || C.gray} />
              <View style={styles.rowBetween}>
                <Txt style={{ fontSize: 12 }}>{coletor.percentual_atual == null ? "Sem leitura" : coletor.percentual_atual + "%"}</Txt>
                <Txt style={styles.smallMuted}>{coletor.atualizado_em ? new Date(coletor.atualizado_em).toLocaleString() : "Aguardando leitura"}</Txt>
              </View>
              {!!coletor.setor && <Txt style={[styles.smallMuted, { marginTop: 8 }]}>{coletor.unidade} · {coletor.setor}</Txt>}
            </Card>
          </Pressable>
        ))}
      </>}
    </Page>
  );
}

export function DetailScreen({ navigation, route }) {
  const inicial = route.params?.collector;
  const [coletor, setColetor] = useState(inicial || null);
  const [leituras, setLeituras] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const lista = await listarColetores();
      const atual = lista.find((item) => item.id === inicial?.id) || inicial || lista[0] || null;
      setColetor(atual);
      if (atual) setLeituras(await listarLeituras(atual.id));
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, [inicial]);

  useFocusEffect(useCallback(() => {
    carregar();
    const intervalo = setInterval(carregar, 30000);
    const canal = supabase && inicial?.id ? supabase.channel("leituras-" + inicial.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leituras", filter: "coletor_id=eq." + inicial.id }, carregar)
      .subscribe() : null;
    return () => {
      clearInterval(intervalo);
      if (canal && supabase) supabase.removeChannel(canal);
    };
  }, [carregar, inicial]));

  const offline = coletor?.estado === "offline";
  const pontos = leituras.map((leitura) => leitura.percentual).filter((valor) => valor != null);

  return (
    <Page title={coletor?.nome || "Detalhes"} subtitle="Leituras recebidas do coletor"
      onBack={() => navigation.goBack()}
      onSettings={coletor ? () => navigation.navigate("Settings", { collector: coletor }) : undefined}>
      <RequestState loading={carregando} error={erro}
        empty={!coletor && !carregando ? "Selecione um coletor na visão geral." : ""}
        retry={carregar} />
      {coletor && <>
        <Card>
          <Txt style={styles.smallMuted}>Preenchimento</Txt>
          <View style={styles.rowBetween}>
            <Txt style={{ fontSize: 32, color: tones[coletor.estado]?.[0] || C.gray }}>
              {coletor.percentual_atual == null ? "—" : coletor.percentual_atual + "%"}
            </Txt>
            <Badge label={rotulos[coletor.estado] || coletor.estado} />
          </View>
          <Progress level={coletor.percentual_atual} color={tones[coletor.estado]?.[0] || C.gray} />
          <Txt style={styles.smallMuted}>{coletor.atualizado_em
            ? (offline ? "Última comunicação: " : "Última leitura: ") + new Date(coletor.atualizado_em).toLocaleString()
            : "Nenhuma leitura recebida"}</Txt>
          <Txt style={[styles.smallMuted, { marginTop: 8 }]}>{coletor.unidade}{coletor.setor ? " · " + coletor.setor : ""}{coletor.referencia ? " · " + coletor.referencia : ""}</Txt>
        </Card>
        <View style={styles.twoColumns}>
          <Card style={{ flex: 1 }}><Txt style={styles.smallMuted}>Sensor</Txt><Txt style={styles.metricValue}>{coletor.qualidade || "Sem leitura"}</Txt></Card>
          <Card style={{ flex: 1 }}><Txt style={styles.smallMuted}>Conexão</Txt><Txt style={[styles.metricValue, { color: offline ? C.gray : C.green }]}>{offline ? "Offline" : "Online"}</Txt></Card>
        </View>
        <Chart title="Leituras recentes" values={pontos} />
        <Button title="Abrir coletas" onPress={() => navigation.navigate("Coletas", { collector: coletor })} />
      </>}
    </Page>
  );
}

