import { useEffect, useState } from "react";
import { ActivityIndicator, StatusBar, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useFonts, Inter_400Regular } from "@expo-google-fonts/inter";
import { C } from "./tema";
import styles from "./estilos";
import { AppNavigator } from "./navegacao/NavegadorAplicativo";
import { LoginScreen } from "./telas/TelaLogin";
import { supabase, supabaseConfigurado } from "./servicos/supabase";

const Root = createNativeStackNavigator<any>();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular });
  const [session, setSession] = useState(null);
  const [sessionLoaded, setSessionLoaded] = useState(!supabaseConfigurado);

  useEffect(() => {
    if (!supabase) {
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setSessionLoaded(true);
    });
    return () => data.subscription.unsubscribe();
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
          {session && supabaseConfigurado
            ? <Root.Screen name="App" component={AppNavigator} />
            : <Root.Screen name="Login" component={LoginScreen} />}
        </Root.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

