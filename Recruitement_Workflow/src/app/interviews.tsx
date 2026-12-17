import { createElement, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { isAxiosError } from 'axios';
import { getCurrentOrganizationUser } from '@/services/auth.service';
import { getInterviewSchedulingOptions, getInterviews, scheduleInterview, type Interview, type InterviewSchedulingOptions } from '@/services/interview-management.service';
import { useTheme } from '@/hooks/use-theme';
import { firstValidationError, reportValidationError } from '@/utils/validation';

const interviewTypes = ['VIDEO', 'PHONE', 'IN_PERSON'] as const;

export default function Interviews() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 600;
  const [items, setItems] = useState<Interview[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [app, setApp] = useState('');
  const [type, setType] = useState<(typeof interviewTypes)[number]>('VIDEO');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('30');
  const [url, setUrl] = useState('');
  const [location, setLocation] = useState('');
  const [selectedInterviewers, setSelectedInterviewers] = useState<number[]>([]);
  const [schedulingOptions, setSchedulingOptions] = useState<InterviewSchedulingOptions>({ applications: [], interviewers: [] });
  const [selector, setSelector] = useState<'application' | 'interviewers' | null>(null);
  const [selectorSearch, setSelectorSearch] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [interviews, user] = await Promise.all([getInterviews(), getCurrentOrganizationUser()]);
      setItems(interviews);
      const canSchedule = user.permissions.includes('interview.manage');
      setCanManage(canSchedule);
      if (canSchedule) setSchedulingOptions(await getInterviewSchedulingOptions());
      setError('');
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Could not load interviews.' : 'Could not load interviews.');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function create() {
    setError('');
    setSuccess('');
    const applicationId = Number(app.trim());
    const durationMinutes = Number(duration.trim());
    const scheduledAt = new Date(`${date.trim()}T${time.trim()}`);
    const panelIds = selectedInterviewers;

    const validationError = firstValidationError(
      (!Number.isSafeInteger(applicationId) || !schedulingOptions.applications.some((item) => item.id === applicationId)) && 'Select a shortlisted application.',
      !title.trim() && 'Enter an interview title.',
      (!date.trim() || !time.trim() || Number.isNaN(scheduledAt.getTime())) && 'Choose a valid interview date and time.',
      (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) && 'Duration must be between 1 and 1440 minutes.',
      !panelIds.length && 'Select at least one active interviewer.',
      (type === 'VIDEO' && !!url.trim() && !/^https?:\/\//i.test(url.trim())) && 'Meeting URL must start with http:// or https://.',
      (type === 'IN_PERSON' && !location.trim()) && 'Enter the interview location.',
    );
    if (validationError) { reportValidationError(validationError); return; }

    setSaving(true);
    try {
      await scheduleInterview({
        application_id: applicationId,
        interview_type: type,
        title: title.trim(),
        // MySQL DATETIME expects a local wall-clock value without ISO's T/Z suffix.
        scheduled_at: `${date.trim()} ${time.trim()}:00`,
        duration_minutes: durationMinutes,
        meeting_url: url.trim() || undefined,
        location: location.trim() || undefined,
        panel_member_ids: panelIds,
      });
      setApp(''); setTitle(''); setDate(''); setTime(''); setUrl(''); setLocation(''); setSelectedInterviewers([]);
      setSuccess('Interview scheduled successfully.');
      await load();
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Could not schedule the interview.' : 'Could not schedule the interview.');
    } finally {
      setSaving(false);
    }
  }

  function field(label: string, value: string, onChangeText: (value: string) => void, placeholder: string, options: { keyboardType?: 'numeric' | 'default'; helper?: string; autoCapitalize?: 'none' | 'sentences' } = {}) {
    return <View style={[styles.field, compact && styles.fullField]} key={label}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={options.keyboardType}
        autoCapitalize={options.autoCapitalize}
        autoCorrect={false}
        editable={!saving}
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
      />
      {options.helper ? <Text style={[styles.helper, { color: theme.textSecondary }]}>{options.helper}</Text> : null}
    </View>;
  }

  function dateTimeField(label: string, kind: 'date' | 'time', value: string, onChangeText: (value: string) => void) {
    const style = [styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }];
    return <View style={[styles.field, compact && styles.fullField]} key={label}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      {Platform.OS === 'web'
        ? createElement('input', {
            type: kind,
            value,
            disabled: saving,
            onChange: (event) => onChangeText(event.currentTarget.value),
            style: { height: 48, width: '100%', boxSizing: 'border-box', border: `1px solid ${theme.border}`, borderRadius: 11, padding: '0 13px', fontSize: 14, color: theme.text, backgroundColor: theme.background, fontFamily: 'inherit' },
          })
        : <TextInput
            accessibilityLabel={label}
            value={value}
            onChangeText={onChangeText}
            placeholder={kind === 'date' ? 'YYYY-MM-DD' : 'HH:MM'}
            placeholderTextColor={theme.textSecondary}
            editable={!saving}
            style={style}
          />}
    </View>;
  }

  const selectedApplication = schedulingOptions.applications.find((item) => item.id === Number(app));
  const selectedInterviewerNames = schedulingOptions.interviewers.filter((item) => selectedInterviewers.includes(item.id)).map((item) => `${[item.first_name, item.last_name].filter(Boolean).join(' ')} (#${item.id})`);
  const selectorOptions = (selector === 'application' ? schedulingOptions.applications : schedulingOptions.interviewers).filter((option) => {
    const person = option as InterviewSchedulingOptions['interviewers'][number];
    const candidate = option as InterviewSchedulingOptions['applications'][number];
    const searchable = selector === 'application'
      ? `${candidate.first_name} ${candidate.last_name ?? ''} ${candidate.job_title} ${candidate.email} ${candidate.id}`
      : `${person.first_name} ${person.last_name ?? ''} ${person.email} ${person.id}`;
    return searchable.toLowerCase().includes(selectorSearch.trim().toLowerCase());
  });

  return <ScrollView contentContainerStyle={[styles.page, { backgroundColor: theme.background }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
    <View style={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow, { color: theme.primary }]}>PEOPLE OPERATIONS</Text>
          <Text style={[styles.title, { color: theme.text }]}>Interview management</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Schedule interviews and keep each candidate conversation on track.</Text>
        </View>
        <View style={[styles.countBadge, { backgroundColor: theme.primaryMuted }]}><Text style={[styles.count, { color: theme.primary }]}>{items.length}</Text><Text style={[styles.countLabel, { color: theme.primary }]}>interviews</Text></View>
      </View>

      {canManage ? <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Schedule an interview</Text>
            <Text style={[styles.helper, { color: theme.textSecondary }]}>Use a shortlisted application and assign at least one active interviewer.</Text>
          </View>
          <View style={[styles.stepBadge, { backgroundColor: theme.primaryMuted }]}><Text style={[styles.stepBadgeText, { color: theme.primary }]}>NEW</Text></View>
        </View>

        <View style={styles.fields}>
          <View style={[styles.field, compact && styles.fullField]}>
            <Text style={[styles.label, { color: theme.text }]}>Shortlisted candidate</Text>
            <Pressable accessibilityRole="button" onPress={() => { setSelectorSearch(''); setSelector('application'); }} disabled={!schedulingOptions.applications.length || saving} style={[styles.input, styles.selectInput, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <Text numberOfLines={1} style={{ color: selectedApplication ? theme.text : theme.textSecondary }}>{selectedApplication ? `${selectedApplication.first_name} ${selectedApplication.last_name ?? ''} · ${selectedApplication.job_title} · #${selectedApplication.id}` : schedulingOptions.applications.length ? 'Choose a shortlisted candidate' : 'No shortlisted candidates available'}</Text>
              <Text style={{ color: theme.textSecondary }}>⌄</Text>
            </Pressable>
          </View>
          {field('Interview title', title, setTitle, 'e.g. Product design interview')}
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>Interview format</Text>
            <View style={styles.typeRow}>{interviewTypes.map((option) => {
              const selected = type === option;
              return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => setType(option)} style={[styles.typeChip, { borderColor: selected ? theme.primary : theme.border, backgroundColor: selected ? theme.primaryMuted : theme.background }]}>
                <Text style={[styles.typeText, { color: selected ? theme.primary : theme.text }]}>{option.replace('_', ' ')}</Text>
              </Pressable>;
            })}</View>
          </View>
          {dateTimeField('Interview date', 'date', date, setDate)}
          {dateTimeField('Interview time', 'time', time, setTime)}
          {field('Duration (minutes)', duration, setDuration, '30', { keyboardType: 'numeric' })}
          <View style={[styles.field, compact && styles.fullField]}>
            <Text style={[styles.label, { color: theme.text }]}>Interviewers</Text>
              <Pressable accessibilityRole="button" onPress={() => { setSelectorSearch(''); setSelector('interviewers'); }} disabled={!schedulingOptions.interviewers.length || saving} style={[styles.input, styles.selectInput, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <Text numberOfLines={1} style={{ color: selectedInterviewerNames.length ? theme.text : theme.textSecondary }}>{selectedInterviewerNames.length ? selectedInterviewerNames.join(', ') : schedulingOptions.interviewers.length ? 'Choose one or more active interviewers' : 'No active interviewers available'}</Text>
              <Text style={{ color: theme.textSecondary }}>⌄</Text>
            </Pressable>
            <Text style={[styles.helper, { color: theme.textSecondary }]}>Select all interviewers for the panel.</Text>
          </View>
          {type === 'VIDEO' ? field('Meeting link (optional)', url, setUrl, 'https://meet.example.com/…', { helper: 'Add a secure video meeting URL.', autoCapitalize: 'none' }) : null}
          {type === 'IN_PERSON' ? field('Location', location, setLocation, 'Office, room, or address') : null}
          {type === 'PHONE' ? field('Additional location or dial-in (optional)', location, setLocation, 'Phone or dial-in details') : null}
        </View>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!!success && <Text accessibilityRole="alert" style={[styles.success, { color: theme.primary }]}>{success}</Text>}
        <Pressable accessibilityRole="button" disabled={saving} onPress={() => void create()} style={({ pressed }) => [styles.button, { backgroundColor: theme.primary }, (pressed || saving) && styles.buttonPressed]}>
          {saving ? <ActivityIndicator color={theme.primaryText} /> : <Text style={[styles.buttonText, { color: theme.primaryText }]}>Schedule interview</Text>}
        </Pressable>
      </View> : <View style={[styles.notice, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}><Text style={[styles.helper, { color: theme.textSecondary }]}>You can view interviews, but scheduling requires interview management access.</Text></View>}

      <Modal visible={selector !== null} transparent animationType="fade" onRequestClose={() => setSelector(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => { setSelector(null); setSelectorSearch(''); }}>
          <Pressable onPress={(event) => event.stopPropagation()} style={[styles.modalCard, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{selector === 'application' ? 'Choose shortlisted candidate' : 'Choose interviewers'}</Text>
              {selector === 'interviewers' ? <Pressable onPress={() => { setSelector(null); setSelectorSearch(''); }}><Text style={[styles.modalDone, { color: theme.primary }]}>Done</Text></Pressable> : null}
            </View>
            <TextInput value={selectorSearch} onChangeText={setSelectorSearch} placeholder={selector === 'application' ? 'Search candidate, role, email, or ID' : 'Search interviewer, email, or ID'} placeholderTextColor={theme.textSecondary} style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
            <ScrollView style={styles.optionsList}>
              {selectorOptions.length ? selectorOptions.map((option) => {
                const isApplication = selector === 'application';
                const id = option.id;
                const selected = isApplication ? Number(app) === id : selectedInterviewers.includes(id);
                const person = option as InterviewSchedulingOptions['interviewers'][number];
                const candidate = option as InterviewSchedulingOptions['applications'][number];
                return <Pressable key={id} onPress={() => {
                  if (isApplication) { setApp(String(id)); setSelector(null); }
                  else setSelectedInterviewers((current) => selected ? current.filter((value) => value !== id) : [...current, id]);
                }} style={[styles.option, { borderBottomColor: theme.border }]}>
                  <View style={styles.optionCopy}>
                    <Text style={[styles.optionTitle, { color: theme.text }]}>{person.first_name} {person.last_name ?? ''}</Text>
                    <Text style={[styles.helper, { color: theme.textSecondary }]}>{isApplication ? `${candidate.job_title} · ${candidate.email} · Application #${candidate.id}` : `${person.email} · Interviewer #${person.id}`}</Text>
                  </View>
                  <Text style={[styles.optionCheck, { color: selected ? theme.primary : theme.textSecondary }]}>{selected ? '✓' : isApplication ? '' : '○'}</Text>
                </Pressable>;
              }) : <Text style={[styles.helper, { color: theme.textSecondary, textAlign: 'center', padding: 20 }]}>{selector === 'application' ? 'No shortlisted applications match that search.' : 'No active interviewers match that search.'}</Text>}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <View style={styles.listHeader}><View><Text style={[styles.sectionTitle, { color: theme.text }]}>Scheduled interviews</Text><Text style={[styles.helper, { color: theme.textSecondary }]}>Open an interview to view its panel and feedback.</Text></View></View>
      {busy ? <ActivityIndicator style={styles.loader} color={theme.primary} /> : items.length ? items.map((interview) => <Pressable key={interview.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/interview-details', params: { id: String(interview.id) } } as never)} style={({ pressed }) => [styles.interviewCard, { borderColor: theme.border, backgroundColor: theme.backgroundElement }, pressed && styles.buttonPressed]}>
        <View style={styles.interviewTop}>
          <View style={styles.interviewCopy}>
            <Text style={[styles.interviewTitle, { color: theme.text }]}>{interview.title}</Text>
            <Text style={[styles.candidate, { color: theme.textSecondary }]}>{interview.candidate_first_name} {interview.candidate_last_name ?? ''} · {interview.job_title}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: interview.status === 'SCHEDULED' ? theme.primaryMuted : theme.background }]}><Text style={[styles.statusText, { color: interview.status === 'SCHEDULED' ? theme.primary : theme.textSecondary }]}>{interview.status.replace('_', ' ')}</Text></View>
        </View>
        <View style={styles.metaRow}><Text style={[styles.meta, { color: theme.textSecondary }]}>{new Date(interview.scheduled_at).toLocaleString()}</Text><Text style={[styles.meta, { color: theme.textSecondary }]}>{interview.duration_minutes} min · {interview.interview_type.replace('_', ' ')}</Text></View>
      </Pressable>) : <View style={[styles.empty, { borderColor: theme.border }]}><Text style={[styles.emptyTitle, { color: theme.text }]}>No interviews yet</Text><Text style={[styles.helper, { color: theme.textSecondary }]}>Scheduled interviews will appear here.</Text></View>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 20, paddingBottom: 36 },
  content: { width: '100%', maxWidth: 940, alignSelf: 'center', gap: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  headerCopy: { flex: 1, gap: 5 },
  eyebrow: { fontSize: 10, letterSpacing: 1.1, fontWeight: '800' },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '800' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  countBadge: { minWidth: 72, alignItems: 'center', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  count: { fontSize: 19, fontWeight: '800' },
  countLabel: { fontSize: 10, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 17 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sectionCopy: { flex: 1, gap: 4 },
  sectionTitle: { fontSize: 19, fontWeight: '800' },
  helper: { fontSize: 12, lineHeight: 18 },
  stepBadge: { borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 },
  stepBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  field: { flexGrow: 1, flexBasis: '46%', minWidth: 230, gap: 7 },
  fullField: { minWidth: '100%' },
  label: { fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, fontSize: 14 },
  selectInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 560, maxHeight: '80%', alignSelf: 'center', borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  modalDone: { fontSize: 14, fontWeight: '800' },
  optionsList: { flexGrow: 0 },
  option: { minHeight: 62, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 12 },
  optionCopy: { flex: 1, gap: 3 },
  optionTitle: { fontSize: 14, fontWeight: '700' },
  optionCheck: { fontSize: 18, fontWeight: '800', paddingHorizontal: 6 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 13 },
  typeText: { fontSize: 12, fontWeight: '700' },
  error: { color: '#B42318', fontSize: 13, lineHeight: 19 },
  success: { fontSize: 13, fontWeight: '700' },
  button: { minHeight: 49, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonPressed: { opacity: 0.72 },
  buttonText: { fontSize: 14, fontWeight: '800' },
  notice: { borderWidth: 1, borderRadius: 14, padding: 15 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  loader: { marginVertical: 14 },
  interviewCard: { borderWidth: 1, borderRadius: 15, padding: 16, gap: 13 },
  interviewTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  interviewCopy: { flex: 1, gap: 5 },
  interviewTitle: { fontSize: 15, fontWeight: '800' },
  candidate: { fontSize: 13, lineHeight: 19 },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { fontSize: 10, fontWeight: '800' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12 },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 20, alignItems: 'center', gap: 5 },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
});
