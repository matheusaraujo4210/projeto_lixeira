import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Feather } from "@expo/vector-icons";
import { C } from "../tema";
import styles from "../estilos";
import { OverviewScreen, DetailScreen } from "../telas/TelasPainel";
import { AlertsScreen, CollectionsScreen, HistoryScreen } from "../telas/TelasOperacao";
import { SettingsScreen } from "../telas/TelaConfiguracoes";

const Home = createNativeStackNavigator<any>();
const More = createNativeStackNavigator<any>();
const Tabs = createBottomTabNavigator<any>();
const stackOptions: NativeStackNavigationOptions = {
  headerShown: false,
  animation: "slide_from_right",
  contentStyle: { backgroundColor: C.background },
};

function HomeNavigator() {
  return (
    <Home.Navigator id="Home" screenOptions={stackOptions}>
      <Home.Screen name="Overview" component={OverviewScreen} />
      <Home.Screen name="Detail" component={DetailScreen} />
      <Home.Screen name="Settings" component={SettingsScreen} />
    </Home.Navigator>
  );
}

function MoreNavigator() {
  return (
    <More.Navigator id="More" screenOptions={stackOptions}>
      <More.Screen name="History" component={HistoryScreen} />
      <More.Screen name="Settings" component={SettingsScreen} />
    </More.Navigator>
  );
}

export function AppNavigator() {
  const icons = {
    Inicio: "home",
    Alertas: "bell",
    Coletas: "truck",
    Mais: "menu",
  };

  return (
    <Tabs.Navigator id="Tabs"
      screenOptions={({ route }) => ({
        headerShown: false,
        animation: "fade",
        tabBarActiveTintColor: C.green,
        tabBarInactiveTintColor: C.muted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: {
          fontFamily: "Inter_400Regular",
          fontSize: 11,
        },
        tabBarIcon: ({ color, size }) => (
          <Feather
            name={icons[route.name]}
            size={size - 3}
            color={color}
          />
        ),
      })}
    >
      <Tabs.Screen
        name="Inicio"
        component={HomeNavigator}
        options={{ title: "Início" }}
      />
      <Tabs.Screen name="Alertas" component={AlertsScreen} />
      <Tabs.Screen name="Coletas" component={CollectionsScreen} />
      <Tabs.Screen name="Mais" component={MoreNavigator} />
    </Tabs.Navigator>
  );
}
