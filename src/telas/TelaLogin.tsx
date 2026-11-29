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
  const [nome, setNome] = useState("");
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
    if (!nome.trim() || !email.trim() || !senha || !confirmacaoSenha) {
      setMensagem("Preencha todos os campos para criar sua conta.");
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
        options: { data: { nome: nome.trim() } },
      });
      if (error) {
        setMensagem(error.message);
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
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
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
        <Txt style={styles.brandSubtitle}>Monitoramento inteligente de coletores</Txt>

        <View style={styles.loginForm}>
          {modoCadastro && <Field label="Nome" icon="user" value={nome} onChangeText={setNome}
            placeholder="Seu nome" />}
          <Field label="Email" icon="mail" value={email} onChangeText={setEmail}
            placeholder="Digite seu email real" keyboardType="email-address" />
          <Field label="Senha" icon="lock" value={senha} onChangeText={setSenha}
            placeholder="••••••••" secureTextEntry />
          {modoCadastro && <Field label="Confirmar senha" icon="lock" value={confirmacaoSenha}
            onChangeText={setConfirmacaoSenha} placeholder="Digite a senha novamente" secureTextEntry />}
          {!!mensagem && <Txt style={{ color: mensagemSucesso ? C.green : C.red, marginVertical: 8 }}>{mensagem}</Txt>}
          <Button title={carregando ? "Aguarde" : modoCadastro ? "Criar conta" : "Entrar"}
            onPress={modoCadastro ? cadastrar : entrar} disabled={carregando} />
          {!modoCadastro && <Pressable onPress={recuperarSenha} style={{ padding: 16 }} disabled={carregando}>
            <Txt style={styles.forgotPassword}>Esqueci minha senha</Txt>
          </Pressable>}
          <Pressable onPress={() => {
            setModoCadastro(!modoCadastro);
            setMensagem("");
            setMensagemSucesso(false);
          }} style={{ padding: 12 }} disabled={carregando}>
            <Txt style={styles.forgotPassword}>
              {modoCadastro ? "Já tem uma conta? Entrar" : "Não tem conta? Criar cadastro"}
            </Txt>
          </Pressable>
        </View>

        <View style={{ flex: 1, minHeight: 80 }} />
        <Txt style={styles.loginFooter}>Gestão eficiente • Operação sustentável</Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

