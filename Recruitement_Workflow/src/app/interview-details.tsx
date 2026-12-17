import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { isAxiosError } from 'axios';
import { useTheme } from '@/hooks/use-theme';
import { getCurrentOrganizationUser } from '@/services/auth.service';
import { completeInterview, getInterview, getInterviewHistory, sendInterviewFeedback, updateInterview, type Interview, type InterviewHistoryItem } from '@/services/interview-management.service';

export default function InterviewDetails() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<Interview | null>(null);
  const [history, setHistory] = useState<InterviewHistoryItem[]>([]);
  const [canViewHistory, setCanViewHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [canComplete, setCanComplete] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [canSubmitFeedback, setCanSubmitFeedback] = useState(false);
  const [needsFeedbackAccess, setNeedsFeedbackAccess] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(0);
  const [error, setError] = useState('');
  const [rating, setRating] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [strengths, setStrengths] = useState('');
  const [weaknesses, setWeaknesses] = useState('');
  const [comments, setComments] = useState('');

  const load = useCallback(async () => {
    try {
      const [interview, user] = await Promise.all([getInterview(Number(id)), getCurrentOrganizationUser()]);
      const role = user.role_name.toLowerCase();
      const assigned = interview.panel_members.some((member) => Number(member.id) === Number(user.user_id));
      setCurrentUserId(Number(user.user_id));
      setItem(interview);
      const historyAllowed = (role === 'recruiter' || role === 'hiring manager') && user.permissions.includes('interview.view');
      setCanViewHistory(historyAllowed);
      setHistory(historyAllowed ? await getInterviewHistory(Number(id)) : []);
      setCanComplete(
        (role === 'recruiter' && user.permissions.includes('interview.manage')) ||
        (role === 'interviewer' && assigned && user.permissions.includes('interview.feedback')),
      );
      setCanCancel(role === 'recruiter' && user.permissions.includes('interview.manage'));
      setCanSubmitFeedback(role === 'interviewer' && assigned && user.permissions.includes('interview.feedback'));
      setNeedsFeedbackAccess(role === 'interviewer' && assigned && !user.permissions.includes('interview.feedback'));
      setError('');
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Unable to load interview' : 'Unable to load interview');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function complete() {
    setCompleting(true);
    setError('');
    try {
      setItem(await completeInterview(Number(id)));
      await load();
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Unable to complete interview' : 'Unable to complete interview');
    } finally {
      setCompleting(false);
    }
  }

  async function feedback() {
    try {
      await sendInterviewFeedback(Number(id), { rating: Number(rating), recommendation, strengths, weaknesses, comments });
      setError('Feedback submitted');
      await load();
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Unable to submit feedback' : 'Unable to submit feedback');
    }
  }

  async function cancel() {
    try {
      setItem(await updateInterview(Number(id), { status: 'CANCELLED' }));
      await load();
    } catch (cause) {
      setError(isAxiosError(cause) ? cause.response?.data?.message ?? 'Unable to cancel' : 'Unable to cancel');
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color={theme.primary} />;

  return (
    <ScrollView contentContainerStyle={[styles.page, { backgroundColor: theme.background }]}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Text style={{ color: theme.primary }}>Back</Text></Pressable>
      {item && <>
        <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>
        <Text style={{ color: theme.text }}>{item.candidate_first_name} {item.candidate_last_name ?? ''} · {item.job_title}</Text>
        <Text style={{ color: theme.textSecondary }}>{item.interview_type} · {new Date(item.scheduled_at).toLocaleString()} · {item.duration_minutes} min · {item.status}</Text>
        <Text style={{ color: theme.textSecondary }}>{item.meeting_url ?? item.location ?? ''}</Text>
        <Text style={[styles.heading, { color: theme.text }]}>Panel members</Text>
        {item.panel_members.map((member) => <Text key={member.id} style={{ color: theme.text }}>{[member.first_name, member.last_name].filter(Boolean).join(' ') || member.email} · {member.email}</Text>)}
        {item.status === 'SCHEDULED' && canComplete && <Pressable disabled={completing} onPress={() => void complete()} style={[styles.button, { backgroundColor: theme.primary }, completing && styles.disabled]}>
          {completing ? <ActivityIndicator color={theme.primaryText} /> : <Text style={{ color: theme.primaryText, fontWeight: '700' }}>Mark Completed</Text>}
        </Pressable>}
        {needsFeedbackAccess ? <Text style={{ color: theme.textSecondary }}>Your organization administrator needs to grant the Interviewer role the interview.feedback permission before you can complete interviews or submit feedback.</Text> : null}
        {item.status === 'SCHEDULED' && canCancel && <Pressable onPress={() => void cancel()} style={[styles.cancel, { borderColor: theme.danger }]}><Text style={{ color: theme.danger }}>Cancel interview</Text></Pressable>}
        {item.status === 'COMPLETED' && canSubmitFeedback && !item.feedback.some((entry) => Number(entry.interviewer_id) === currentUserId) && <>
          <Text style={[styles.heading, { color: theme.text }]}>Submit feedback</Text>
          {[
            ['Rating (1–5)', rating, setRating],
            ['Recommendation', recommendation, setRecommendation],
            ['Strengths', strengths, setStrengths],
            ['Weaknesses', weaknesses, setWeaknesses],
            ['Comments', comments, setComments],
          ].map(([label, value, setter]: any) => <TextInput key={label} placeholder={label} placeholderTextColor={theme.textSecondary} value={value} onChangeText={setter} style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundElement }]} />)}
          <Pressable onPress={() => void feedback()} style={[styles.button, { backgroundColor: theme.primary }]}><Text style={{ color: theme.primaryText, fontWeight: '700' }}>Submit feedback</Text></Pressable>
        </>}
        <Text style={[styles.heading, { color: theme.text }]}>Feedback ({item.feedback.length})</Text>
        {item.feedback.length ? item.feedback.map((entry) => <View key={entry.id} style={[styles.feedbackCard, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{[entry.interviewer_first_name, entry.interviewer_last_name].filter(Boolean).join(' ') || 'Interviewer'} · {entry.rating}/5</Text>
          <Text style={{ color: theme.textSecondary }}>Recommendation: {entry.recommendation}</Text>
          {entry.strengths ? <Text style={{ color: theme.textSecondary }}>Strengths: {entry.strengths}</Text> : null}
          {entry.weaknesses ? <Text style={{ color: theme.textSecondary }}>Weaknesses: {entry.weaknesses}</Text> : null}
          {entry.comments ? <Text style={{ color: theme.textSecondary }}>Comments: {entry.comments}</Text> : null}
        </View>) : <Text style={{ color: theme.textSecondary }}>No feedback has been submitted yet.</Text>}
        {item.status === 'COMPLETED' && canSubmitFeedback && item.feedback.some((entry) => Number(entry.interviewer_id) === currentUserId) ? <Text style={{ color: theme.textSecondary }}>You have already submitted feedback for this interview.</Text> : null}
        {canViewHistory ? <>
          <Text style={[styles.heading, { color: theme.text }]}>Interview history</Text>
          {history.length ? history.map((entry) => <View key={entry.id} style={styles.historyItem}>
            <Text style={{ color: theme.text, fontWeight: '700' }}>{entry.action.replace(/_/g, ' ')}</Text>
            <Text style={{ color: theme.textSecondary }}>{entry.previous_value ? `${entry.previous_value} → ` : ''}{entry.new_value ?? ''}</Text>
            <Text style={{ color: theme.textSecondary }}>{entry.actor_name || entry.actor_type} · {new Date(entry.created_at).toLocaleString()}</Text>
          </View>) : <Text style={{ color: theme.textSecondary }}>No interview history yet.</Text>}
        </> : null}
      </>}
      {!!error && <Text style={{ color: error === 'Feedback submitted' ? theme.success : theme.danger }}>{error}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 12, flexGrow: 1 },
  title: { fontSize: 25, fontWeight: '800' },
  heading: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 9, padding: 12 },
  button: { padding: 13, borderRadius: 9, alignItems: 'center' },
  cancel: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 9, padding: 11 },
  historyItem: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 4 },
  feedbackCard: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 5 },
  disabled: { opacity: 0.6 },
});
