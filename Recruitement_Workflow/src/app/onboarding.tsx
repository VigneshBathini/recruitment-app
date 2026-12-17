import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { isAxiosError } from 'axios';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { reportValidationError } from '@/utils/validation';
import { getOnboardingDashboard, getOnboardingOptions, getOnboardingRecords, initiateOnboarding, type OnboardingDashboard, type OnboardingOptions, type OnboardingRecord } from '@/services/onboarding-management.service';
import { getCurrentOrganizationUser } from '@/services/auth.service';

const statuses = ['', 'INITIATED', 'IN_PROGRESS', 'READY_TO_JOIN', 'COMPLETED', 'CANCELLED'];
const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateLabel(value: string) {
  if (!value) return 'Choose a target joining date';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function OnboardingScreen() {
  const theme = useTheme();
  const [records, setRecords] = useState<OnboardingRecord[]>([]);
  const [dashboard, setDashboard] = useState<OnboardingDashboard | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [offerId, setOfferId] = useState('');
  const [offerPickerVisible, setOfferPickerVisible] = useState(false);
  const [offerSearch, setOfferSearch] = useState('');
  const [options, setOptions] = useState<OnboardingOptions>({ accepted_offers: [], employees: [] });
  const [canManage, setCanManage] = useState(false);
  const [joinDate, setJoinDate] = useState('');
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const selectedOffer = options.accepted_offers.find((offer) => offer.id === Number(offerId));
  const filteredOffers = options.accepted_offers.filter((offer) => `${offer.candidate_first_name} ${offer.candidate_last_name ?? ''} ${offer.candidate_email} ${offer.job_title}`.toLowerCase().includes(offerSearch.trim().toLowerCase()));
  const calendarOffset = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1).getDay();
  const calendarStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1 - calendarOffset);
  const calendarCells = Array.from({ length: 42 }, (_, index) => new Date(calendarStart.getFullYear(), calendarStart.getMonth(), calendarStart.getDate() + index));

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true); setError('');
    try {
      const [counts, items, context] = await Promise.all([getOnboardingDashboard(), getOnboardingRecords({ search, status: filter || undefined }), getCurrentOrganizationUser()]);
      const canStart = context.permissions.includes('onboarding.manage');
      setCanManage(canStart);
      const availableOptions = canStart ? await getOnboardingOptions() : { accepted_offers: [], employees: [] };
      setOptions(availableOptions);
      setDashboard(counts); setRecords(items);
    } catch (problem) { setError((isAxiosError(problem) ? problem.response?.data?.message : null) ?? 'Unable to load onboarding records.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [search, filter]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function initiate() {
    const id = Number(offerId);
    if (!options.accepted_offers.some((offer) => offer.id === id)) { reportValidationError('Select an accepted offer that does not already have onboarding.'); return; }
    setBusy(true); setError('');
    try { const created = await initiateOnboarding({ offer_id: id, ...(joinDate.trim() ? { target_join_date: joinDate.trim() } : {}) }); setOfferId(''); setJoinDate(''); await load(true); router.push({ pathname: '/onboarding-details', params: { onboardingId: String(created.id) } }); }
    catch (problem) { setError((isAxiosError(problem) ? problem.response?.data?.message : null) ?? 'Unable to initiate onboarding.'); }
    finally { setBusy(false); }
  }

  return <ScrollView contentContainerStyle={[styles.content, { backgroundColor: theme.background }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={theme.primary} />}>
    <View style={styles.page}>
      <View style={styles.header}><View><Text style={[styles.eyebrow, { color: theme.primary }]}>PEOPLE OPERATIONS</Text><Text style={[styles.title, { color: theme.text }]}>Onboarding</Text></View><Pressable onPress={() => router.push('/recruiter-dashboard')} style={[styles.outline, { borderColor: theme.border }]}><Text style={{ color: theme.text }}>Dashboard</Text></Pressable></View>
      {dashboard ? <View style={styles.stats}>{[['Total', dashboard.total], ...statuses.slice(1).map((status) => [status.replace(/_/g, ' '), dashboard.onboarding_by_status[status] ?? 0] as [string, number])].map(([label, value]) => <View key={label} style={[styles.stat, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}><Text style={[styles.statValue, { color: theme.primary }]}>{value}</Text><Text style={{ color: theme.textSecondary }}>{label}</Text></View>)}</View> : null}
      {canManage ? <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}><View style={{ flex: 1, gap: 4 }}><Text style={[styles.sectionTitle, { color: theme.text }]}>Start onboarding</Text><Text style={{ color: theme.textSecondary, lineHeight: 20 }}>Select an accepted offer to fill in candidate and role details.</Text></View><View style={[styles.countBadge, { backgroundColor: theme.primaryMuted }]}><Text style={{ color: theme.primary, fontWeight: '800' }}>{options.accepted_offers.length} available</Text></View></View>
        <Text style={[styles.label, { color: theme.text }]}>Accepted offer</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={selectedOffer ? `Selected offer: ${selectedOffer.candidate_first_name} ${selectedOffer.candidate_last_name ?? ''}, ${selectedOffer.job_title}` : 'Choose an accepted offer'} disabled={busy || !options.accepted_offers.length} onPress={() => { setOfferSearch(''); setOfferPickerVisible(true); }} style={({ pressed }) => [styles.offerSelect, { borderColor: selectedOffer ? theme.primary : theme.border, backgroundColor: theme.background }, pressed && { opacity: 0.82 }, !options.accepted_offers.length && { opacity: 0.65 }]}>
          <View style={[styles.offerIcon, { backgroundColor: theme.primaryMuted }]}><Text style={{ color: theme.primary, fontWeight: '900', fontSize: 17 }}>✓</Text></View>
          <View style={{ flex: 1, gap: 3 }}><Text style={{ color: selectedOffer ? theme.text : theme.textSecondary, fontWeight: '700' }}>{selectedOffer ? `${selectedOffer.candidate_first_name} ${selectedOffer.candidate_last_name ?? ''}`.trim() : options.accepted_offers.length ? 'Choose an accepted offer' : 'No accepted offers available'}</Text><Text numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 12 }}>{selectedOffer ? `${selectedOffer.job_title} · ${selectedOffer.candidate_email}` : 'Accepted offers without onboarding are listed here'}</Text></View>
          <Text style={{ color: theme.primary, fontSize: 18, fontWeight: '800' }}>⌄</Text>
        </Pressable>
        {selectedOffer ? <View style={[styles.offerSummary, { backgroundColor: theme.primaryMuted }]}><Text style={{ color: theme.text, fontWeight: '700' }}>{selectedOffer.currency} {Number(selectedOffer.annual_ctc).toLocaleString()} · {selectedOffer.employment_type}</Text><Text style={{ color: theme.textSecondary, fontSize: 12 }}>Offer #{selectedOffer.id} · Proposed start {String(selectedOffer.start_date).slice(0, 10)}</Text></View> : null}
        <Text style={[styles.label, { color: theme.text }]}>Target joining date <Text style={{ color: theme.textSecondary, fontWeight: '400' }}>· Optional</Text></Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Target joining date: ${joinDate ? dateLabel(joinDate) : 'not set'}`} onPress={() => { const current = joinDate ? new Date(`${joinDate}T00:00:00`) : new Date(); setCalendarMonth(new Date(current.getFullYear(), current.getMonth(), 1)); setDatePickerVisible(true); }} style={({ pressed }) => [styles.dateSelect, { borderColor: joinDate ? theme.primary : theme.border, backgroundColor: theme.background }, pressed && { opacity: 0.82 }]}><View style={[styles.dateIcon, { backgroundColor: theme.primaryMuted }]}><Text style={{ color: theme.primary, fontWeight: '800' }}>▦</Text></View><Text style={{ flex: 1, color: joinDate ? theme.text : theme.textSecondary, fontWeight: '700' }}>{dateLabel(joinDate)}</Text><Text style={{ color: theme.primary, fontSize: 18 }}>⌄</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy || !selectedOffer} onPress={() => void initiate()} style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: busy || !selectedOffer ? 0.5 : pressed ? 0.8 : 1 }]}><Text style={{ color: theme.primaryText, fontWeight: '800' }}>{busy ? 'Starting...' : 'Initiate onboarding'}</Text></Pressable>
      </View> : null}
      <Modal visible={offerPickerVisible} transparent animationType="fade" onRequestClose={() => setOfferPickerVisible(false)}>
        <View style={styles.modalBackdrop}><View style={[styles.offerModal, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <View style={styles.modalHeading}><View style={{ flex: 1, gap: 4 }}><Text style={[styles.sectionTitle, { color: theme.text }]}>Select accepted offer</Text><Text style={{ color: theme.textSecondary }}>Choose the candidate starting onboarding.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close offer list" onPress={() => setOfferPickerVisible(false)} style={[styles.closeButton, { backgroundColor: theme.backgroundSelected }]}><Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>×</Text></Pressable></View>
          <TextInput autoFocus value={offerSearch} onChangeText={setOfferSearch} placeholder="Search candidate, email, or role" placeholderTextColor={theme.textSecondary} style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
          <ScrollView style={styles.offerOptions} keyboardShouldPersistTaps="handled">{filteredOffers.length ? filteredOffers.map((offer) => <Pressable key={offer.id} accessibilityRole="button" onPress={() => { setOfferId(String(offer.id)); setJoinDate(String(offer.start_date).slice(0, 10)); setOfferPickerVisible(false); }} style={({ pressed }) => [styles.offerOption, { borderColor: Number(offerId) === offer.id ? theme.primary : theme.border, backgroundColor: Number(offerId) === offer.id ? theme.primaryMuted : theme.background }, pressed && { opacity: 0.8 }]}><View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.text, fontWeight: '800' }}>{offer.candidate_first_name} {offer.candidate_last_name ?? ''}</Text><Text style={{ color: theme.textSecondary, fontSize: 12 }}>{offer.job_title} · {offer.candidate_email}</Text><Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>{offer.currency} {Number(offer.annual_ctc).toLocaleString()} · Start {String(offer.start_date).slice(0, 10)}</Text></View>{Number(offerId) === offer.id ? <Text style={{ color: theme.primary, fontWeight: '900' }}>✓</Text> : null}</Pressable>) : <View style={styles.emptyOffers}><Text style={{ color: theme.textSecondary, textAlign: 'center' }}>{options.accepted_offers.length ? 'No offers match that search.' : 'No accepted offers are ready for onboarding yet.'}</Text></View>}</ScrollView>
        </View></View>
      </Modal>
      <Modal visible={datePickerVisible} transparent animationType="fade" onRequestClose={() => setDatePickerVisible(false)}>
        <View style={styles.modalBackdrop}><View style={[styles.dateModal, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <View style={styles.modalHeading}><View style={{ flex: 1, gap: 4 }}><Text style={[styles.sectionTitle, { color: theme.text }]}>Target joining date</Text><Text style={{ color: theme.textSecondary }}>Choose a date or leave it unset.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close calendar" onPress={() => setDatePickerVisible(false)} style={[styles.closeButton, { backgroundColor: theme.backgroundSelected }]}><Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>×</Text></Pressable></View>
          <View style={styles.calendarHeader}><Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} style={[styles.monthButton, { backgroundColor: theme.background }]}><Text style={{ color: theme.text, fontSize: 18 }}>‹</Text></Pressable><Text style={{ color: theme.text, fontWeight: '800', fontSize: 16 }}>{calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text><Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} style={[styles.monthButton, { backgroundColor: theme.background }]}><Text style={{ color: theme.text, fontSize: 18 }}>›</Text></Pressable></View>
          <View style={styles.calendarGrid}>{weekdayLabels.map((weekday, index) => <Text key={`${weekday}-${index}`} style={[styles.weekday, { color: theme.textSecondary }]}>{weekday}</Text>)}{calendarCells.map((date) => { const key = dateKey(date); const chosen = key === joinDate; const today = key === dateKey(new Date()); const inDisplayedMonth = date.getMonth() === calendarMonth.getMonth(); return <Pressable key={key} accessibilityRole="button" accessibilityLabel={date.toLocaleDateString()} accessibilityState={{ selected: chosen }} onPress={() => { setJoinDate(key); setDatePickerVisible(false); }} style={({ pressed }) => [styles.dayCell, { backgroundColor: chosen ? theme.primary : 'transparent', borderColor: today && !chosen ? theme.primary : 'transparent' }, pressed && { opacity: 0.75 }]}><Text style={{ color: chosen ? theme.primaryText : inDisplayedMonth ? theme.text : theme.textSecondary, opacity: inDisplayedMonth || chosen ? 1 : 0.55, fontWeight: chosen || today ? '800' : '500' }}>{date.getDate()}</Text></Pressable>; })}</View>
          <View style={styles.dateActions}><Pressable accessibilityRole="button" onPress={() => { setJoinDate(''); setDatePickerVisible(false); }} style={[styles.clearDate, { borderColor: theme.border }]}><Text style={{ color: theme.text }}>Clear date</Text></Pressable><Pressable accessibilityRole="button" onPress={() => { const today = new Date(); setJoinDate(dateKey(today)); setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setDatePickerVisible(false); }} style={[styles.todayButton, { backgroundColor: theme.primary }]}><Text style={{ color: theme.primaryText, fontWeight: '800' }}>Today</Text></Pressable></View>
        </View></View>
      </Modal>
      <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}><Text style={[styles.sectionTitle, { color: theme.text }]}>Onboarding records</Text><TextInput value={search} onChangeText={setSearch} placeholder="Search candidate, email, job, offer" placeholderTextColor={theme.textSecondary} style={[styles.input, { color: theme.text, borderColor: theme.border }]} /><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{statuses.map((status) => <Pressable key={status || 'all'} onPress={() => setFilter(status)} style={[styles.filter, { borderColor: filter === status ? theme.primary : theme.border, backgroundColor: filter === status ? theme.primaryMuted : 'transparent' }]}><Text style={{ color: filter === status ? theme.primary : theme.text }}>{status || 'All'}</Text></Pressable>)}</ScrollView>
        {loading ? <ActivityIndicator color={theme.primary} /> : error ? <Text style={styles.error}>{error}</Text> : records.length === 0 ? <Text style={{ color: theme.textSecondary }}>No onboarding records found.</Text> : <View style={styles.list}>{records.map((record) => <Pressable key={record.id} onPress={() => router.push({ pathname: '/onboarding-details', params: { onboardingId: String(record.id) } })} style={[styles.record, { borderColor: theme.border }]}><Text style={[styles.recordTitle, { color: theme.text }]}>{record.candidate_first_name} {record.candidate_last_name ?? ''} · {record.job_title}</Text><Text style={{ color: theme.textSecondary }}>{record.candidate_email} · Offer {record.offer_id}</Text><Text style={{ color: theme.primary, fontWeight: '700' }}>{record.status.replace(/_/g, ' ')}</Text></Pressable>)}</View>}
      </View>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({ content: { flexGrow: 1, padding: 22 }, page: { width: '100%', maxWidth: 1060, alignSelf: 'center', gap: 18 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, eyebrow: { fontSize: 10, letterSpacing: 1, fontWeight: '800' }, title: { fontSize: 28, fontWeight: '800', marginTop: 5 }, outline: { borderWidth: 1, borderRadius: 10, padding: 11 }, stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 }, stat: { flexGrow: 1, minWidth: 105, borderWidth: 1, borderRadius: 12, padding: 13, gap: 5 }, statValue: { fontSize: 22, fontWeight: '800' }, card: { borderWidth: 1, borderRadius: 17, padding: 18, gap: 12 }, sectionTitle: { fontSize: 18, fontWeight: '800' }, sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 }, countBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 }, label: { fontSize: 13, fontWeight: '700', marginBottom: -6 }, input: { borderWidth: 1, borderRadius: 11, padding: 12, minHeight: 46 }, offerSelect: { minHeight: 72, borderWidth: 1.5, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 }, offerIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, offerSummary: { borderRadius: 11, padding: 12, gap: 5 }, dateSelect: { minHeight: 58, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 11 }, dateIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, modalBackdrop: { flex: 1, padding: 20, justifyContent: 'center', backgroundColor: 'rgba(15, 18, 32, 0.5)' }, offerModal: { width: '100%', maxWidth: 560, maxHeight: '82%', alignSelf: 'center', borderWidth: 1, borderRadius: 20, padding: 17, gap: 14 }, dateModal: { width: '100%', maxWidth: 380, alignSelf: 'center', borderWidth: 1, borderRadius: 20, padding: 17, gap: 17 }, modalHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 }, closeButton: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, offerOptions: { flexShrink: 1 }, offerOption: { minHeight: 76, borderWidth: 1, borderRadius: 12, marginBottom: 8, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }, emptyOffers: { minHeight: 130, alignItems: 'center', justifyContent: 'center', padding: 20 }, calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, monthButton: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }, weekday: { width: '14.2857%', height: 34, textAlign: 'center', textAlignVertical: 'center', fontSize: 12, fontWeight: '700' }, dayCell: { width: '14.2857%', height: 42, borderWidth: 1, borderRadius: 21, alignItems: 'center', justifyContent: 'center' }, dateActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, clearDate: { minHeight: 42, borderWidth: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }, todayButton: { minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, button: { borderRadius: 11, minHeight: 46, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, filters: { gap: 8 }, filter: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 }, list: { gap: 10 }, record: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 5 }, recordTitle: { fontWeight: '700', fontSize: 15 }, error: { color: '#B42318' } });
