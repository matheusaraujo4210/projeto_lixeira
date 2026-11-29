import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C } from "../tema";
import { Txt, Button, Badge, Card, Field, Page, RequestState } from "../componentes/ComponentesComuns";
import { buscarPerfilAtual, cadastrarColetor, listarColetores, salvarConfiguracaoColetor } from "../servicos/dados";
import { supabase } from "../servicos/supabase";
import styles from "../estilos";

function converterNumero(texto) {
  return Number(texto.replace(",", "."));
}

export function SettingsScreen({ navigation, route }) {
  const coletorInicial = route.params?.collector;
  const [coletores, setColetores] = useState([]);
  const [perfil, setPerfil] = useState(null);
  const [coletor, setColetor] = useState(coletorInicial || null);
  const [altura, setAltura] = useState("");
  const [atencao, setAtencao] = useState("");
  const [limite, setLimite] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [salvandoCadastro, setSalvandoCadastro] = useState(false);
  const [novoColetor, setNovoColetor] = useState({
    codigo: "",
    nome: "",
    codigoDispositivo: "",
    sensorCodigo: "",
    unidade: "",
    setor: "",
    referencia: "",
    alturaUtilCm: "",
    limiteAtencaoPct: "75",
    limiteColetaPct: "90",
  });
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [lista, perfilAtual] = await Promise.all([listarColetores(), buscarPerfilAtual()]);
      setColetores(lista);
      setPerfil(perfilAtual);
      const atual = lista.find((item) => item.id === coletorInicial?.id) || coletorInicial || null;
      setColetor(atual);
      if (atual) {
        setAltura(String(atual.altura_util_cm ?? ""));
        setAtencao(String(atual.limite_atencao_pct ?? ""));
        setLimite(String(atual.limite_coleta_pct ?? ""));
      }
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setCarregando(false);
    }
  }, [coletorInicial]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  const podeEditar = perfil?.perfil === "gestor" || perfil?.perfil === "administrador";

  async function salvar() {
    if (!coletor || !podeEditar || salvando) return;
    setSalvando(true);
    setErro("");
    setMensagem("");
    try {
      await salvarConfiguracaoColetor(coletor.id, {
        altura_util_cm: converterNumero(altura),
        limite_atencao_pct: converterNumero(atencao),
        limite_coleta_pct: converterNumero(limite),
      });
      setMensagem("Configuração salva. Versão " + ((coletor.versao_configuracao || 0) + 1) + " ficará disponível para consulta do dispositivo.");
      await carregar();
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setSalvando(false);
    }
  }

  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) setErro(error.message);
  }

  async function criarColetor() {
    if (!podeEditar || salvandoCadastro) return;
    setSalvandoCadastro(true);
    setErro("");
    try {
      await cadastrarColetor({
        ...novoColetor,
        alturaUtilCm: converterNumero(novoColetor.alturaUtilCm),
        limiteAtencaoPct: converterNumero(novoColetor.limiteAtencaoPct),
        limiteColetaPct: converterNumero(novoColetor.limiteColetaPct),
      });
      setCadastroAberto(false);
      setNovoColetor({ codigo: "", nome: "", codigoDispositivo: "", sensorCodigo: "", unidade: "", setor: "", referencia: "", alturaUtilCm: "", limiteAtencaoPct: "75", limiteColetaPct: "90" });
      setMensagem("Coletor cadastrado.");
      await carregar();
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setSalvandoCadastro(false);
    }
  }

  function campoNovo(chave, valor) {
    setNovoColetor((atual) => ({ ...atual, [chave]: valor }));
  }

  return (
    <Page title="Configurações" subtitle={coletor?.nome || "Conta e coletores"}
      onBack={coletor ? () => navigation.goBack() : undefined}>
      {coletor ? <>
        <Card>
          <Txt style={{ fontSize: 15, marginBottom: 6 }}>Parâmetros do coletor</Txt>
          <Txt style={[styles.muted, { marginBottom: 16 }]}>A altura útil é a distância entre o sensor e o fundo do recipiente.</Txt>
          <Field label="Altura útil (cm)" value={altura} onChangeText={setAltura} placeholder="Ex.: 120" keyboardType="decimal-pad" editable={podeEditar} />
          <Field label="Limite de atenção (%)" value={atencao} onChangeText={setAtencao} placeholder="Ex.: 75" keyboardType="decimal-pad" editable={podeEditar} />
          <Field label="Limite de coleta (%)" value={limite} onChangeText={setLimite} placeholder="Ex.: 90" keyboardType="decimal-pad" editable={podeEditar} />
          <Button title={salvando ? "Salvando" : "Salvar parâmetros"} onPress={salvar} disabled={!podeEditar || salvando} />
          {!podeEditar && <Txt style={[styles.muted, { marginTop: 12 }]}>Apenas gestores podem alterar estes parâmetros.</Txt>}
          {!!mensagem && <Txt style={[styles.muted, { marginTop: 12 }]}>{mensagem}</Txt>}
        </Card>

        <Card>
          <Txt style={{ fontSize: 15, marginBottom: 16 }}>Diagnóstico</Txt>
          <View style={styles.diagnosticRow}>
            <View style={styles.inline}><Feather name="wifi" size={17} color={C.green} /><Txt style={styles.muted}>Conexão</Txt></View>
            <Badge label={coletor.estado === "offline" ? "Offline" : "Online"} />
          </View>
          <View style={styles.diagnosticRow}>
            <View style={styles.inline}><Feather name="clock" size={17} color={C.green} /><Txt style={styles.muted}>Última comunicação</Txt></View>
            <Txt style={{ fontSize: 12 }}>{coletor.atualizado_em ? new Date(coletor.atualizado_em).toLocaleString() : "Aguardando"}</Txt>
          </View>
          <View style={styles.diagnosticRow}>
            <View style={styles.inline}><Feather name="activity" size={17} color={C.green} /><Txt style={styles.muted}>Versão de configuração</Txt></View>
            <Txt style={{ fontSize: 12 }}>{coletor.versao_configuracao ?? 1}</Txt>
          </View>
        </Card>
      </> : <>
        <Card>
          <Txt style={styles.cardTitle}>Conta</Txt>
          <Txt style={[styles.muted, { marginTop: 8 }]}>{perfil?.nome || perfil?.email || "Usuário"}</Txt>
          <Txt style={styles.smallMuted}>
            {perfil?.perfil === "administrador" ? "Administrador" : perfil?.perfil === "gestor" ? "Gestor" : "Operador"}
          </Txt>
        </Card>
        {podeEditar && <Button title={cadastroAberto ? "Fechar cadastro" : "Cadastrar coletor"} outline onPress={() => setCadastroAberto(!cadastroAberto)} />}
        {cadastroAberto && <Card>
          <Txt style={styles.cardTitle}>Novo coletor</Txt>
          <Txt style={[styles.muted, { marginVertical: 10 }]}>O dispositivo precisa estar cadastrado antes de vinculá-lo.</Txt>
          <Field label="Código do coletor" value={novoColetor.codigo} onChangeText={(v) => campoNovo("codigo", v)} placeholder="Ex.: C-01" />
          <Field label="Nome" value={novoColetor.nome} onChangeText={(v) => campoNovo("nome", v)} placeholder="Nome exibido no app" />
          <Field label="Código do dispositivo (opcional)" value={novoColetor.codigoDispositivo} onChangeText={(v) => campoNovo("codigoDispositivo", v)} placeholder="Código cadastrado no banco" />
          <Field label="Código do sensor" value={novoColetor.sensorCodigo} onChangeText={(v) => campoNovo("sensorCodigo", v)} placeholder="Ex.: sensor_1" />
          <Field label="Unidade" value={novoColetor.unidade} onChangeText={(v) => campoNovo("unidade", v)} placeholder="Unidade ou prédio" />
          <Field label="Setor" value={novoColetor.setor} onChangeText={(v) => campoNovo("setor", v)} placeholder="Setor" />
          <Field label="Ponto de referência" value={novoColetor.referencia} onChangeText={(v) => campoNovo("referencia", v)} placeholder="Localização curta" />
          <Field label="Altura útil (cm)" value={novoColetor.alturaUtilCm} onChangeText={(v) => campoNovo("alturaUtilCm", v)} placeholder="Ex.: 120" keyboardType="decimal-pad" />
          <Field label="Limite de atenção (%)" value={novoColetor.limiteAtencaoPct} onChangeText={(v) => campoNovo("limiteAtencaoPct", v)} keyboardType="decimal-pad" />
          <Field label="Limite de coleta (%)" value={novoColetor.limiteColetaPct} onChangeText={(v) => campoNovo("limiteColetaPct", v)} keyboardType="decimal-pad" />
          <Button title={salvandoCadastro ? "Salvando" : "Salvar coletor"} onPress={criarColetor} disabled={salvandoCadastro} />
        </Card>}
        {!!mensagem && <Txt style={[styles.muted, { marginTop: 10 }]}>{mensagem}</Txt>}
        <RequestState loading={carregando} error={erro}
          empty={!coletores.length && !carregando ? "Nenhum coletor foi cadastrado." : ""}
          retry={carregar} />
        {coletores.map((item) => (
          <Pressable key={item.id} onPress={() => navigation.push("Settings", { collector: item })}>
            <Card>
              <View style={styles.rowBetween}>
                <View><Txt style={styles.cardTitle}>{item.nome}</Txt><Txt style={styles.smallMuted}>{item.unidade} · {item.setor}</Txt></View>
                <Feather name="chevron-right" size={18} color={C.muted} />
              </View>
            </Card>
          </Pressable>
        ))}
        <Button title="Sair da conta" outline onPress={sair} />
      </>}
      {!!erro && !carregando && <Txt style={{ color: C.red, marginTop: 12 }}>{erro}</Txt>}
      <View style={{ alignItems: "center", marginTop: 18 }}>
        <Txt style={{ fontSize: 12 }}>E5 Resíduos</Txt>
        <Txt style={styles.smallMuted}>Monitoramento de coletores</Txt>
      </View>
    </Page>
  );
}

