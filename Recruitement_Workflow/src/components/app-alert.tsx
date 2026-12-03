import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

export type AppAlertButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type AppAlertOptions = {
  title: string;
  message?: string;
  buttons?: AppAlertButton[];
  variant?: 'info' | 'success' | 'warning' | 'error';
};

type ActiveAlert = AppAlertOptions & { id: number };
type Listener = (alert: ActiveAlert | null) => void;

let currentId = 0;
const listeners = new Set<Listener>();

export function showAppAlert(options: AppAlertOptions) {
  const alert = { ...options, id: ++currentId };
  listeners.forEach((listener) => listener(alert));
}

// Drop-in adapter for existing Alert.alert(title, message, buttons) call sites.
export const Alert = {
  alert(title: string, message?: string, buttons?: AppAlertButton[]) {
    const destructive = buttons?.some((button) => button.style === 'destructive');
    const normalizedTitle = title.toLowerCase();
    const successful = /success|created|updated|saved|issued|welcome/.test(normalizedTitle);
    const validation = /validation|select organization/.test(normalizedTitle);
    showAppAlert({ title, message, buttons, variant: destructive || validation ? 'warning' : successful ? 'success' : 'error' });
  },
};

export function AppAlertHost() {
  const theme = useTheme();
  const [alert, setAlert] = useState<ActiveAlert | null>(null);

  useEffect(() => {
    const listener: Listener = setAlert;
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  if (!alert) return null;

  const close = (button?: AppAlertButton) => {
    setAlert(null);
    button?.onPress?.();
  };
  const variantColor = alert.variant === 'error' || alert.variant === 'warning'
    ? theme.danger
    : alert.variant === 'success' ? theme.success : theme.primary;
  const buttons = alert.buttons?.length ? alert.buttons : [{ text: 'OK' }];

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close()}>
      <View style={styles.backdrop}>
        <View accessibilityRole="alert" style={[styles.dialog, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <View style={[styles.accent, { backgroundColor: variantColor }]} />
          <Text style={[styles.title, { color: theme.text }]}>{alert.title}</Text>
          {alert.message ? <Text style={[styles.message, { color: theme.textSecondary }]}>{alert.message}</Text> : null}
          <View style={styles.actions}>
            {buttons.map((button, index) => {
              const destructive = button.style === 'destructive';
              const cancel = button.style === 'cancel';
              return (
                <Pressable
                  key={`${alert.id}-${index}`}
                  accessibilityRole="button"
                  onPress={() => close(button)}
                  style={[
                    styles.button,
                    destructive
                      ? { backgroundColor: theme.danger }
                      : cancel
                        ? { backgroundColor: theme.backgroundElement, borderColor: theme.border, borderWidth: 1 }
                        : { backgroundColor: theme.primary },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: destructive ? theme.dangerText : cancel ? theme.text : theme.primaryText }]}>{button.text}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.58)' },
  dialog: { width: '100%', maxWidth: 440, borderWidth: 1, borderRadius: 18, padding: 22, gap: 14, overflow: 'hidden' },
  accent: { height: 4, marginHorizontal: -22, marginTop: -22, marginBottom: 2 },
  title: { fontSize: 19, fontWeight: '800' },
  message: { fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 9, marginTop: 4 },
  button: { minHeight: 42, minWidth: 76, borderRadius: 10, paddingHorizontal: 15, justifyContent: 'center', alignItems: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
});
