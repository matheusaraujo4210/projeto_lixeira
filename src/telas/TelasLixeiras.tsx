import { useCallback, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../servicos/supabase";
import { atualizarNivel, atualizarStatusSolicitacao, excluirLixeira, listarLixeiras, listarSolicitacoes, salvarLixeira, solicitarColeta } from "../servicos/dadosLixeiras";
import { Badge, Button, Card, Field, Page, Progress, RequestState, Txt } from "../componentes/ComponentesComuns";
import { C } from "../tema";
import styles from "../estilos";

const tipos = ["Orgânico", "Reciclável", "Papel", "Plástico", "Metal", "Vidro", "Rejeito", "Outro"];
const vazio = { nome: "", endereco: "", ponto_referencia: "", capacidade_litros: "", tipo_residuo: "Orgânico" };
const statusNome = { solicitada: "Solicitada", em_andamento: "Em andamento", concluida: "Concluída", cancelada: "Cancelada" };
const situacao = (nivel: number) => nivel >= 90 ? "Cheia" : nivel >= 75 ? "Próxima da capacidade" : nivel > 0 ? "Parcialmente cheia" : "Vazia";

export function PainelScreen({ navigation }) {
  const [bins, setBins] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const [b, r] = await Promise.all([listarLixeiras(), listarSolicitacoes()]); setBins(b); setRequests(r); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const abertas = requests.filter((r) => ["solicitada", "em_andamento"].includes(r.status)).length;
  const concluidas = requests.filter((r) => r.status === "concluida").length;
  const cheias = bins.filter((b) => b.nivel_preenchimento >= 75).length;
  return <Page title="Painel" subtitle="Resumo das suas lixeiras">
    <RequestState loading={loading} error={error} empty={!bins.length && !loading ? "Cadastre uma lixeira para começar a acompanhar o sistema." : ""} retry={load} />
    {!!bins.length && <>
      <View style={styles.statsRow}>{[["Lixeiras", bins.length], ["Cheias / atenção", cheias], ["Pendentes", abertas], ["Concluídas", concluidas]].map(([label, value]) => <Card key={label} style={{ flex: 1, minWidth: "44%" }}><Txt style={{ color: C.muted, fontSize: 11 }}>{label}</Txt><Txt style={{ fontSize: 24, marginTop: 5 }}>{value}</Txt></Card>)}</View>
      <View style={styles.rowBetween}><Txt style={styles.sectionTitle}>Níveis simulados</Txt><Pressable onPress={() => navigation.navigate("Lixeiras")}><Txt style={{ color: C.green }}>Ver todas</Txt></Pressable></View>
      {bins.slice(0, 3).map((b) => <Card key={b.id}><View style={styles.rowBetween}><Txt style={styles.cardTitle}>{b.nome}</Txt><Badge label={situacao(b.nivel_preenchimento)} /></View><Progress level={b.nivel_preenchimento} color={b.nivel_preenchimento >= 90 ? C.red : C.green} /><Txt style={styles.smallMuted}>{b.nivel_preenchimento}% · Dado simulado</Txt></Card>)}
    </>}
  </Page>;
}

export function LixeirasScreen() {
  const [bins, setBins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [error, setError] = useState(""); const [form, setForm] = useState<any>(null);
  const load = useCallback(async () => { setLoading(true); setError(""); try { setBins(await listarLixeiras()); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  function set(key: string, value: string) { setForm((f) => ({ ...f, [key]: value })); }
  async function save() {
    if (!form.nome.trim() || !form.endereco.trim() || !form.tipo_residuo.trim() || !Number.isInteger(Number(form.capacidade_litros)) || Number(form.capacidade_litros) <= 0) { setError("Informe nome, endereço, tipo de resíduo e uma capacidade em litros válida."); return; }
    setSaving(true); setError("");
    try { await salvarLixeira(form.id ?? null, { nome: form.nome.trim(), endereco: form.endereco.trim(), ponto_referencia: form.ponto_referencia.trim() || null, capacidade_litros: Number(form.capacidade_litros), tipo_residuo: form.tipo_residuo.trim() }); setForm(null); await load(); }
    catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  function remove(bin: any) { Alert.alert("Excluir lixeira?", `A lixeira “${bin.nome}” e seu histórico de solicitações serão excluídos.`, [{ text: "Cancelar", style: "cancel" }, { text: "Excluir", style: "destructive", onPress: async () => { try { await excluirLixeira(bin.id); await load(); } catch (e) { setError(e.message); } } }]); }
  async function changeLevel(bin: any) { const nivel = (bin.nivel_preenchimento + 25) % 125 > 100 ? 0 : (bin.nivel_preenchimento + 25) % 125; try { await atualizarNivel(bin.id, nivel); await load(); } catch (e) { setError(e.message); } }
  return <Page title="Lixeiras" subtitle={`${bins.length} cadastradas`}>
    <Button title={form ? "Fechar formulário" : "Cadastrar lixeira"} onPress={() => { setError(""); setForm(form ? null : { ...vazio }); }} />
    {form && <Card><Txt style={styles.cardTitle}>{form.id ? "Editar lixeira" : "Nova lixeira"}</Txt><Field label="Nome / identificação" value={form.nome} onChangeText={(v) => set("nome", v)} placeholder="Ex.: Lixeira do pátio"/><Field label="Endereço" value={form.endereco} onChangeText={(v) => set("endereco", v)} placeholder="Rua, número e bairro"/><Field label="Ponto de referência (opcional)" value={form.ponto_referencia} onChangeText={(v) => set("ponto_referencia", v)} placeholder="Próximo à entrada"/><Field label="Capacidade (litros)" value={form.capacidade_litros} onChangeText={(v) => set("capacidade_litros", v)} placeholder="240" keyboardType="number-pad"/><Txt style={styles.fieldLabel}>Tipo de resíduo</Txt><View style={styles.filterRow}>{tipos.map((t) => <Pressable key={t} onPress={() => set("tipo_residuo", t)} style={[styles.summaryPill, form.tipo_residuo === t && { backgroundColor: C.green }]}><Txt style={{ color: form.tipo_residuo === t ? C.white : C.text, fontSize: 12 }}>{t}</Txt></Pressable>)}</View><Button title={saving ? "Salvando…" : "Salvar lixeira"} onPress={save} disabled={saving}/></Card>}
    {!!error && <Txt style={{ color: C.red, marginVertical: 10 }}>{error}</Txt>}
    <RequestState loading={loading} error={!bins.length ? error : ""} empty={!bins.length && !loading ? "Nenhuma lixeira cadastrada." : ""} retry={load}/>
    {bins.map((b) => <Card key={b.id}><View style={styles.rowBetween}><View style={{ flex: 1 }}><Txt style={styles.cardTitle}>{b.nome}</Txt><Txt style={styles.smallMuted}>{b.tipo_residuo} · {b.capacidade_litros} L</Txt></View><Badge label={situacao(b.nivel_preenchimento)} /></View><Txt style={[styles.muted, { marginTop: 8 }]}>{b.endereco}{b.ponto_referencia ? ` · ${b.ponto_referencia}` : ""}</Txt><Progress level={b.nivel_preenchimento} color={b.nivel_preenchimento >= 90 ? C.red : C.green}/><View style={styles.rowBetween}><Txt style={styles.smallMuted}>{b.nivel_preenchimento}% · Simulado</Txt><Txt style={styles.smallMuted}>{new Date(b.ultima_atualizacao).toLocaleString()}</Txt></View><View style={[styles.filterRow, { marginTop: 10 }]}><Button title="+25% simulado" outline onPress={() => changeLevel(b)}/><Button title="Solicitar coleta" onPress={() => Alert.alert("Solicitar coleta", `Solicitar coleta para ${b.nome}?`, [{ text: "Cancelar", style: "cancel" }, { text: "Confirmar", onPress: async () => { try { await solicitarColeta(b.id); Alert.alert("Coleta solicitada com sucesso!"); } catch (e) { setError(e.message); } } }])}/><Button title="Editar" outline onPress={() => setForm({ id: b.id, nome: b.nome, endereco: b.endereco, ponto_referencia: b.ponto_referencia ?? "", capacidade_litros: String(b.capacidade_litros), tipo_residuo: b.tipo_residuo })}/><Pressable accessibilityRole="button" accessibilityLabel={`Excluir ${b.nome}`} onPress={() => remove(b)} style={{ padding: 12 }}><Feather name="trash-2" color={C.red} size={18}/></Pressable></View></Card>)}
  </Page>;
}

export function ColetasScreen() {
  const [bins, setBins] = useState<any[]>([]); const [requests, setRequests] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const [b, r] = await Promise.all([listarLixeiras(), listarSolicitacoes()]); setBins(b); setRequests(r); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function create(id: string) { try { await solicitarColeta(id); Alert.alert("Coleta solicitada com sucesso!"); await load(); } catch (e) { setError(e.message); } }
  async function advance(req: any, status: string) { try { await atualizarStatusSolicitacao(req.id, status); await load(); } catch (e) { setError(e.message); } }
  return <Page title="Coletas" subtitle="Solicitações e histórico">
    {!!bins.length && <Card><Txt style={styles.cardTitle}>Solicitar coleta</Txt><Txt style={[styles.muted, { marginVertical: 8 }]}>Escolha uma das suas lixeiras.</Txt>{bins.map((b) => <Button key={b.id} title={`Solicitar · ${b.nome}`} outline style={{ marginTop: 8 }} onPress={() => Alert.alert("Confirmar solicitação", `Solicitar coleta para ${b.nome}?`, [{ text: "Cancelar", style: "cancel" }, { text: "Confirmar", onPress: () => create(b.id) }])}/>)}</Card>}
    {!!error && <Txt style={{ color: C.red }}>{error}</Txt>}
    <RequestState loading={loading} error={!requests.length ? error : ""} empty={!requests.length && !loading ? "Seu histórico de coletas aparecerá aqui." : ""} retry={load}/>
    {requests.map((r) => <Card key={r.id}><View style={styles.rowBetween}><Txt style={styles.cardTitle}>{r.lixeiras?.nome || "Lixeira"}</Txt><Badge label={statusNome[r.status] || r.status}/></View><Txt style={styles.smallMuted}>{new Date(r.data_solicitacao).toLocaleString()}</Txt><Txt style={styles.muted}>{r.lixeiras?.endereco}</Txt><View style={[styles.filterRow, { marginTop: 10 }]}>{r.status === "solicitada" && <Button title="Iniciar" outline onPress={() => advance(r, "em_andamento")}/ >}{r.status === "em_andamento" && <Button title="Concluir" onPress={() => advance(r, "concluida")}/ >}{["solicitada", "em_andamento"].includes(r.status) && <Button title="Cancelar" outline onPress={() => Alert.alert("Cancelar solicitação?", "Esta ação será registrada no histórico.", [{ text: "Manter", style: "cancel" }, { text: "Cancelar coleta", style: "destructive", onPress: () => advance(r, "cancelada") }])}/>}</View></Card>)}
  </Page>;
}

export function PerfilScreen() {
  const [email, setEmail] = useState(""); const [bins, setBins] = useState<any[]>([]); const [requests, setRequests] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const [{ data: { user }, error: authError }, b, r] = await Promise.all([supabase!.auth.getUser(), listarLixeiras(), listarSolicitacoes()]); if (authError) throw authError; setEmail(user?.email || ""); setBins(b); setRequests(r); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Page title="Perfil" subtitle="Sua conta e atividades"><Card><Txt style={styles.smallMuted}>Conta autenticada</Txt><Txt style={[styles.cardTitle, { marginTop: 6 }]}>{email}</Txt></Card><Txt style={styles.sectionTitle}>Lixeiras associadas</Txt>{bins.map((b) => <Card key={b.id}><Txt style={styles.cardTitle}>{b.nome}</Txt><Txt style={styles.smallMuted}>{b.endereco}</Txt></Card>)}{!bins.length && !loading && <Txt style={styles.muted}>Nenhuma lixeira associada.</Txt>}<Txt style={styles.sectionTitle}>Histórico de solicitações</Txt>{requests.map((r) => <Card key={r.id}><View style={styles.rowBetween}><Txt style={styles.cardTitle}>{r.lixeiras?.nome}</Txt><Badge label={statusNome[r.status] || r.status}/></View><Txt style={styles.smallMuted}>{new Date(r.data_solicitacao).toLocaleString()}</Txt></Card>)}{!!error && <Txt style={{ color: C.red }}>{error}</Txt>}<RequestState loading={loading} error="" empty="" retry={load}/><Button title="Sair da conta" outline onPress={async () => { const { error: signOutError } = await supabase!.auth.signOut(); if (signOutError) setError(signOutError.message); }}/></Page>;
}
