import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, StatusBar, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useFonts, Inter_400Regular } from "@expo-google-fonts/inter";
import { C } from "./tema";
import styles from "./estilos";
import { AppNavigator } from "./navegacao/NavegadorAplicativo";
import { LoginScreen, ResetPasswordScreen } from "./telas/TelaLogin";
import { supabase, supabaseConfigurado } from "./servicos/supabase";

const Root = createNativeStackNavigator<any>();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular });
  const [session, setSession] = useState(null);
  const [recuperandoSenha, setRecuperandoSenha] = useState(false);
  const [sessionLoaded, setSessionLoaded] = useState(!supabaseConfigurado);

  useEffect(() => {
    if (!supabase) {
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") setRecuperandoSenha(true);
      if (event === "USER_UPDATED") setRecuperandoSenha(false);
      if (event === "SIGNED_OUT") setRecuperandoSenha(false);
      setSessionLoaded(true);
    });
    async function consumirLink(url: string | null) {
      if (!url || !url.startsWith("e5residuos://")) return;
      const hash = url.includes("#") ? url.slice(url.indexOf("#") + 1) : "";
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1).split("#")[0] : "";
      const params = new URLSearchParams(query || hash);
      if (params.get("type") === "recovery" || url.includes("redefinir-senha")) setRecuperandoSenha(true);
      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      const code = params.get("code");
      try {
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (error) throw error;
        }
      } catch {
        setRecuperandoSenha(false);
      }
    }
    Linking.getInitialURL().then(consumirLink);
    const linkSubscription = Linking.addEventListener("url", ({ url }) => { void consumirLink(url); });
    return () => { data.subscription.unsubscribe(); linkSubscription.remove(); };
  }, []);

  if (!fontsLoaded || !sessionLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={C.green} size="large" />
      </View>
    );
  }

  if (fontError) {
    return (
      <View style={styles.loading}>
        <Text>Não foi possível carregar a fonte. Reabra o app.</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <NavigationContainer>
        <Root.Navigator id="Root" key={session ? "sessao" : "entrada"} screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: { backgroundColor: C.background },
        }}>
          {recuperandoSenha && session && supabaseConfigurado
            ? <Root.Screen name="ResetPassword" component={ResetPasswordScreen} />
            : session && supabaseConfigurado
            ? <Root.Screen name="App" component={AppNavigator} />
            : <Root.Screen name="Login" component={LoginScreen} />}
        </Root.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

