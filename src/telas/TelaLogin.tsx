import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "../tema";
import { Txt, Button, Field } from "../componentes/ComponentesComuns";
import { supabase, supabaseConfigurado } from "../servicos/supabase";
import styles from "../estilos";

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [modoCadastro, setModoCadastro] = useState(false);
  const [modoRecuperacao, setModoRecuperacao] = useState(false);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacaoSenha, setConfirmacaoSenha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [mensagemSucesso, setMensagemSucesso] = useState(false);

  async function entrar() {
    if (!supabaseConfigurado || !supabase) {
      setMensagem("Configure o endereço e a chave pública do Supabase para entrar.");
      return;
    }
    if (!email.trim() || !senha) { setMensagem("Informe seu email e senha."); return; }
    setCarregando(true);
    setMensagem("");
    setMensagemSucesso(false);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
      if (error) setMensagem(error.message);
    } catch {
      setMensagem("Não foi possível conectar ao Supabase. Verifique sua conexão e tente novamente.");
    } finally {
      setCarregando(false);
    }
  }

  async function cadastrar() {
    if (!supabaseConfigurado || !supabase) {
      setMensagem("Configure o endereço e a chave pública do Supabase para criar uma conta.");
      return;
    }
    if (!email.trim() || !senha || !confirmacaoSenha) {
      setMensagem("Preencha todos os campos para criar sua conta.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setMensagem("Informe um endereço de email válido.");
      return;
    }
    if (senha !== confirmacaoSenha) {
      setMensagem("As senhas não coincidem.");
      return;
    }

    setCarregando(true);
    setMensagem("");
    setMensagemSucesso(false);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password: senha,
      });
      if (error) {
        setMensagem(error.message.toLowerCase().includes("already registered") || error.message.toLowerCase().includes("already exists")
          ? "Este email já está cadastrado. Entre na sua conta ou recupere a senha."
          : error.message);
      } else if (!data.session) {
        setModoCadastro(false);
        setSenha("");
        setConfirmacaoSenha("");
        setMensagemSucesso(true);
        setMensagem("Conta criada. Confirme seu email e depois entre com sua senha.");
      }
    } catch {
      setMensagem("Não foi possível conectar ao Supabase. Verifique sua conexão e tente novamente.");
    } finally {
      setCarregando(false);
    }
  }

  async function recuperarSenha() {
    if (!supabaseConfigurado || !supabase) {
      setMensagem("Configure o Supabase para recuperar o acesso.");
      return;
    }
    if (!email.trim()) {
      setMensagem("Informe o email da conta.");
      return;
    }
    setCarregando(true);
    setMensagem("");
    setMensagemSucesso(false);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: "e5residuos://redefinir-senha" });
      setMensagemSucesso(!error);
      setMensagem(error ? error.message : "Se a conta existir, enviaremos as instruções.");
    } catch {
      setMensagem("Não foi possível conectar ao Supabase. Tente novamente.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.loginScroll, { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.brandIcon}>
          <MaterialCommunityIcons name="recycle" size={36} color={C.white} />
        </View>
        <Txt style={styles.brandTitle}>E5 Resíduos</Txt>
        <Txt style={styles.brandSubtitle}>Simulação de gerenciamento de lixeiras</Txt>

        <View style={styles.loginForm}>
          <Field label="Email" icon="mail" value={email} onChangeText={setEmail}
            placeholder="Digite seu email real" keyboardType="email-address" />
          {!modoRecuperacao && <Field label="Senha" icon="lock" value={senha} onChangeText={setSenha} placeholder="••••••••" secureTextEntry />}
          {modoCadastro && <Field label="Confirmar senha" icon="lock" value={confirmacaoSenha}
            onChangeText={setConfirmacaoSenha} placeholder="Digite a senha novamente" secureTextEntry />}
          {!!mensagem && <Txt style={{ color: mensagemSucesso ? C.green : C.red, marginVertical: 8 }}>{mensagem}</Txt>}
          <Button title={carregando ? "Aguarde" : modoRecuperacao ? "Enviar instruções" : modoCadastro ? "Criar conta" : "Entrar"}
            onPress={modoRecuperacao ? recuperarSenha : modoCadastro ? cadastrar : entrar} disabled={carregando} />
          {!modoCadastro && !modoRecuperacao && <Pressable onPress={() => { setModoRecuperacao(true); setMensagem(""); }} style={{ padding: 16 }} disabled={carregando}>
            <Txt style={styles.forgotPassword}>Esqueci minha senha</Txt>
          </Pressable>}
          <Pressable onPress={() => {
            if (modoRecuperacao) { setModoRecuperacao(false); setMensagem(""); return; }
            setModoCadastro(!modoCadastro);
            setMensagem("");
            setMensagemSucesso(false);
          }} style={{ padding: 12 }} disabled={carregando}>
            <Txt style={styles.forgotPassword}>
              {modoRecuperacao ? "Voltar para entrar" : modoCadastro ? "Já tem uma conta? Entrar" : "Não tem conta? Criar cadastro"}
            </Txt>
          </Pressable>
        </View>

        <View style={{ flex: 1, minHeight: 80 }} />
        <Txt style={styles.loginFooter}>Gestão eficiente • Operação sustentável</Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function ResetPasswordScreen() {
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [busy, setBusy] = useState(false);
  async function atualizar() {
    if (senha.length < 6) { setMensagem("A nova senha deve ter pelo menos 6 caracteres."); return; }
    if (senha !== confirmacao) { setMensagem("As senhas não coincidem."); return; }
    setBusy(true);
    const { error } = await supabase!.auth.updateUser({ password: senha });
    setBusy(false);
    setMensagem(error ? error.message : "Senha atualizada. Você já pode continuar no aplicativo.");
  }
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled">
      <Txt style={styles.brandTitle}>Redefinir senha</Txt>
      <View style={styles.loginForm}><Field label="Nova senha" value={senha} onChangeText={setSenha} secureTextEntry placeholder="Mínimo de 6 caracteres"/><Field label="Confirmar nova senha" value={confirmacao} onChangeText={setConfirmacao} secureTextEntry placeholder="Repita a senha"/>{!!mensagem && <Txt style={{ color: mensagem.startsWith("Senha atualizada") ? C.green : C.red }}>{mensagem}</Txt>}<Button title={busy ? "Atualizando…" : "Salvar nova senha"} onPress={atualizar} disabled={busy}/></View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

