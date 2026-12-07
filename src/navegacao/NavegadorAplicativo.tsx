import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Feather } from "@expo/vector-icons";
import { C } from "../tema";
import styles from "../estilos";
import { PainelScreen, LixeirasScreen, ColetasScreen, PerfilScreen } from "../telas/TelasLixeiras";

const Tabs = createBottomTabNavigator<any>();
const iconByRoute: Record<string, any> = { Painel: "home", Lixeiras: "trash-2", Coletas: "truck", Perfil: "user" };

export function AppNavigator() {
  return <Tabs.Navigator screenOptions={({ route }) => ({
    headerShown: false,
    tabBarActiveTintColor: C.green,
    tabBarInactiveTintColor: C.muted,
    tabBarHideOnKeyboard: true,
    tabBarStyle: styles.tabBar,
    tabBarLabelStyle: { fontFamily: "Inter_400Regular", fontSize: 11 },
    tabBarIcon: ({ color, size }) => <Feather name={iconByRoute[route.name]} size={size - 3} color={color} />,
  })}>
    <Tabs.Screen name="Painel" component={PainelScreen} options={{ title: "Início" }} />
    <Tabs.Screen name="Lixeiras" component={LixeirasScreen} />
    <Tabs.Screen name="Coletas" component={ColetasScreen} />
    <Tabs.Screen name="Perfil" component={PerfilScreen} />
  </Tabs.Navigator>;
}
