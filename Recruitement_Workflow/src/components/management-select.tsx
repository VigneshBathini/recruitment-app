import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export type ManagementSelectOption = {
  label: string;
  value: string;
  description?: string;
};

type Props = {
  label: string;
  value: string;
  options: ManagementSelectOption[];
  placeholder: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  emptyMessage?: string;
  style?: StyleProp<ViewStyle>;
};

export function ManagementSelect({ label, value, options, placeholder, onChange, disabled = false, error, emptyMessage = 'No matching options found.', style }: Props) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.value === value);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized ? options.filter((option) => `${option.label} ${option.description ?? ''} ${option.value}`.toLocaleLowerCase().includes(normalized)) : options;
  }, [options, query]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  return <View style={style}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`} accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setOpen(true)} style={({ pressed }) => [styles.trigger, { backgroundColor: theme.background, borderColor: error ? theme.danger : theme.border, opacity: disabled ? 0.55 : pressed ? 0.82 : 1 }]}>
      <View style={styles.triggerCopy}><ThemedText numberOfLines={1} style={{ color: selected ? theme.text : theme.textSecondary, fontWeight: '700' }}>{selected?.label ?? placeholder}</ThemedText>{selected?.description ? <ThemedText numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 12 }}>{selected.description}</ThemedText> : null}</View>
      <ThemedText style={{ color: theme.primary, fontSize: 18, fontWeight: '800' }}>⌄</ThemedText>
    </Pressable>
    {error ? <ThemedText style={{ color: theme.danger, marginTop: 5 }}>{error}</ThemedText> : null}
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}><Pressable accessibilityRole="button" accessibilityLabel="Close selector" style={StyleSheet.absoluteFill} onPress={close} /><View style={[styles.panel, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <View style={styles.heading}><View style={styles.headingCopy}><ThemedText style={styles.title}>{label}</ThemedText><ThemedText style={{ color: theme.textSecondary, fontSize: 12 }}>Search and select an option</ThemedText></View><Pressable accessibilityRole="button" accessibilityLabel="Close selector" onPress={close} style={[styles.close, { backgroundColor: theme.backgroundSelected }]}><ThemedText style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>×</ThemedText></Pressable></View>
        <TextInput autoFocus accessibilityLabel={`Search ${label.toLocaleLowerCase()}`} value={query} onChangeText={setQuery} placeholder={`Search ${label.toLocaleLowerCase()}`} placeholderTextColor={theme.textSecondary} style={[styles.search, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
        <ScrollView style={styles.options} keyboardShouldPersistTaps="handled">{filtered.length ? filtered.map((option) => { const isSelected = option.value === value; const hasNumericId = /^\d+$/.test(option.value); return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => { onChange(option.value); close(); }} style={({ pressed }) => [styles.option, { borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryMuted : theme.background }, pressed && { opacity: 0.78 }]}>
          <View style={styles.optionCopy}><ThemedText style={{ color: theme.text, fontWeight: '700' }}>{option.label}</ThemedText>{option.description ? <ThemedText style={{ color: theme.textSecondary, fontSize: 12 }}>{option.description}</ThemedText> : null}</View>
          {hasNumericId ? <View style={[styles.idBadge, { backgroundColor: theme.backgroundSelected }]}><ThemedText style={{ color: theme.textSecondary, fontSize: 10, fontWeight: '800' }}>ID {option.value}</ThemedText></View> : null}
          {isSelected ? <ThemedText style={{ color: theme.primary, fontWeight: '900' }}>✓</ThemedText> : null}
        </Pressable>; }) : <View style={styles.empty}><ThemedText style={{ color: theme.textSecondary, textAlign: 'center' }}>{emptyMessage}</ThemedText></View>}</ScrollView>
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  trigger: { minHeight: 54, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  triggerCopy: { flex: 1, gap: 3 },
  backdrop: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(15, 18, 32, 0.5)' },
  panel: { width: '100%', maxWidth: 540, maxHeight: '82%', borderWidth: 1, borderRadius: 20, padding: 17, gap: 13, boxShadow: '0px 12px 30px rgba(0, 0, 0, 0.22)' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingCopy: { flex: 1, gap: 4 },
  title: { fontSize: 17, fontWeight: '800' },
  close: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  search: { minHeight: 46, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10 },
  options: { flexShrink: 1 },
  option: { minHeight: 58, borderWidth: 1, borderRadius: 12, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 9 },
  optionCopy: { flex: 1, gap: 4 },
  idBadge: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 },
  empty: { minHeight: 120, alignItems: 'center', justifyContent: 'center', padding: 20 },
});
