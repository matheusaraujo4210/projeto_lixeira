import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { C, FONT, tones } from "../tema";
import styles from "../estilos";

export function Txt({ children, style, ...props }: any) {
  return (
    <Text
      {...props}
      style={[
        styles.text,
        { fontFamily: FONT },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function IconButton({ icon, onPress, label }: any) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      style={styles.iconButton}
    >
      <Feather name={icon} size={20} color={C.green} />
    </Pressable>
  );
}

export function Button({ title, onPress, outline = false, style, disabled = false }: any) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        outline && styles.buttonOutline,
        pressed && styles.pressed,
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      <Txt
        style={{
          color: outline ? C.green : C.white,
          fontSize: 15,
          textAlign: "center",
        }}
      >
        {title}
      </Txt>
    </Pressable>
  );
}

export function Badge({ label }: any) {
  const [color, backgroundColor] = tones[label] || tones.Normal;

  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <View style={[styles.badgeMark, { backgroundColor: color }]} />
      <Txt style={{ fontSize: 10, color }}>{label}</Txt>
    </View>
  );
}

export function Card({ children, style }: any) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Progress({ level, color = C.green }: any) {
  return (
    <View style={styles.progressTrack}>
      {level !== null && (
        <View
          style={{
            width: Math.max(0, Math.min(100, level)) + "%",
            height: "100%",
            borderRadius: 10,
            backgroundColor: color,
          }}
        />
      )}
    </View>
  );
}

export function RequestState({ loading, error, empty, retry }) {
  if (loading) {
    return <ActivityIndicator color={C.green} style={{ marginVertical: 28 }} />;
  }

  if (error) {
    return (
      <Card>
        <Txt style={styles.cardTitle}>Não foi possível carregar</Txt>
        <Txt style={[styles.muted, { marginTop: 8 }]}>{error}</Txt>
        {retry && <Button title="Tentar novamente" outline style={{ marginTop: 14 }} onPress={retry} />}
      </Card>
    );
  }

  if (empty) {
    return (
      <Card>
        <Txt style={styles.cardTitle}>Ainda não há registros</Txt>
        <Txt style={[styles.muted, { marginTop: 8 }]}>{empty}</Txt>
      </Card>
    );
  }

  return null;
}

export function Page({
  title,
  subtitle,
  children,
  onBack,
  onSettings,
}: any) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {onBack && (
          <IconButton
            icon="arrow-left"
            label="Voltar"
            onPress={onBack}
          />
        )}

        <View style={{ flex: 1 }}>
          <Txt style={styles.title}>{title}</Txt>
          <Txt style={styles.subtitle}>{subtitle}</Txt>
        </View>

        {onSettings && (
          <IconButton
            icon="settings"
            label="Abrir configurações"
            onPress={onSettings}
          />
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function Chart({ title, values = [] }: any) {

  return (
    <Card>
      <Txt style={{ fontSize: 13 }}>{title}</Txt>


      {values.length === 0 ? (
        <Txt style={[styles.muted, { marginTop: 16 }]}>As leituras recebidas aparecerão aqui.</Txt>
      ) : (
      <View style={styles.chart} accessible accessibilityLabel={`${title}: evolução das leituras recebidas`}>
        {values.map((value, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              height: `${value}%`,
              backgroundColor:
                index === values.length - 1
                  ? C.green
                  : C.greenLight,
              borderTopLeftRadius: 5,
              borderTopRightRadius: 5,
            }}
          />
        ))}
      </View>
      )}
    </Card>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  icon,
  secureTextEntry,
  keyboardType,
  editable = true,
}: any) {
  return (
    <View style={styles.fieldGroup}>
      <Txt style={styles.fieldLabel}>{label}</Txt>

      <View style={styles.inputContainer}>
        {icon && (
          <Feather name={icon} size={17} color={C.gray} />
        )}

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          editable={editable}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          style={styles.input}
        />
      </View>
    </View>
  );
}

