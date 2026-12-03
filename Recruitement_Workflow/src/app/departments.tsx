
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import axios from 'axios';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { reportValidationError } from '@/utils/validation';
import { getAccountType } from '@/services/token.service';

import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from '@/schemas/department';

import {
  createDepartment,
  getDepartments,
  updateDepartment,
  type Department,
} from '@/services/departments';

import {
  getManagedOrganizations,
  type Organization,
} from '@/services/organizations';

export default function DepartmentsScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [accountTypeLoaded, setAccountTypeLoaded] = useState(false);
  const [selectedOrganizationId, setSelectedOrganizationId] =
    useState<number | null>(null);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [showOrganizations, setShowOrganizations] = useState(false);

  const [loadingOrganizations, setLoadingOrganizations] = useState(true);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const selectedOrganization = organizations.find(
    (organization) => organization.id === selectedOrganizationId,
  );

  const loadOrganizations = useCallback(async () => {
    setLoadingOrganizations(true);
    setError('');

    try {
      const accountType = await getAccountType();
      setIsPlatformAdmin(accountType === 'platform_admin');
      setAccountTypeLoaded(true);
      const data = await getManagedOrganizations();

      setOrganizations(data);

      setSelectedOrganizationId((currentId) => {
        if (currentId !== null && data.some((item) => item.id === currentId)) {
          return currentId;
        }

        return accountType === 'platform_admin' ? null : data[0]?.id ?? null;
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load organizations.'));
    } finally {
      setLoadingOrganizations(false);
    }
  }, []);

  const loadDepartments = useCallback(async () => {
    if (selectedOrganizationId === null) {
      setDepartments([]);
      return;
    }

    setLoadingDepartments(true);
    setError('');

    try {
      const data = await getDepartments(selectedOrganizationId);
      setDepartments(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load departments.'));
    } finally {
      setLoadingDepartments(false);
    }
  }, [selectedOrganizationId]);

  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  function resetForm() {
    setName('');
    setDescription('');
    setEditingId(null);
    setFeedback('');
  }

  function startEditing(department: Department) {
    setEditingId(department.id);
    setName(department.name);
    setDescription(department.description ?? '');
    setFeedback('');
    setError('');
  }

  async function handleSubmit() {
    if (submitting) return;

    setError('');
    setFeedback('');

    if (selectedOrganizationId === null && editingId === null) {
      setError('Please select an organization first.');
      reportValidationError('Select an organization before creating a department.');
      return;
    }

    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (editingId === null) {
      const validation = createDepartmentSchema.safeParse({
        organization_id: selectedOrganizationId,
        name: trimmedName,
        description: trimmedDescription,
      });

      if (!validation.success) {
        const message = validation.error.issues[0]?.message ?? 'Check your input.';
        setError(message);
        reportValidationError(message);
        return;
      }

      setSubmitting(true);

      try {
        const created = await createDepartment(validation.data);

        if (created.organization_id === selectedOrganizationId) {
          setDepartments((current) => [
            ...current.filter((item) => item.id !== created.id),
            created,
          ].sort((a, b) => a.name.localeCompare(b.name)));
        } else {
          await loadDepartments();
        }

        resetForm();
        setFeedback('Department created successfully.');
      } catch (err) {
        setError(getErrorMessage(err, 'Unable to create department.'));
      } finally {
        setSubmitting(false);
      }

      return;
    }

    const validation = updateDepartmentSchema.safeParse({
      name: trimmedName,
      description: trimmedDescription,
    });

    if (!validation.success) {
      const message = validation.error.issues[0]?.message ?? 'Check your input.';
      setError(message);
      reportValidationError(message);
      return;
    }

    setSubmitting(true);

    try {
      const updated = await updateDepartment(
        editingId,
        validation.data,
        isPlatformAdmin ? selectedOrganizationId ?? undefined : undefined,
      );

      setDepartments((current) =>
        current
          .map((item) => (item.id === editingId ? updated : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );

      resetForm();
      setFeedback('Department updated successfully.');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to update department.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heading}>
          <ThemedText type="title">Department Management</ThemedText>
          <ThemedText themeColor="textSecondary">
            {isPlatformAdmin
              ? 'Choose an organization to view its departments.'
              : 'Manage departments within each organization.'}
          </ThemedText>
        </View>

        <ThemedView
          style={[
            styles.card,
            { borderColor: theme.border },
          ]}
        >
          <ThemedText type="subtitle">
            {isPlatformAdmin ? 'Select Organization' : 'Organization'}
          </ThemedText>

          {loadingOrganizations ? (
            <ActivityIndicator color={theme.primary} />
          ) : organizations.length === 0 ? (
            <ThemedText themeColor="textSecondary">
              {isPlatformAdmin ? 'No organizations found. Create an organization first.' : 'Your organization could not be loaded. Sign in again and retry.'}
            </ThemedText>
          ) : !isPlatformAdmin ? (
            <ThemedText>{selectedOrganization?.name ?? organizations[0].name}</ThemedText>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowOrganizations((value) => !value)}
                style={[
                  styles.selector,
                  { borderColor: theme.border },
                ]}
              >
                <ThemedText>
                  {selectedOrganization?.name ?? 'Select organization'}
                </ThemedText>
                <ThemedText>{showOrganizations ? '▲' : '▼'}</ThemedText>
              </Pressable>

              {showOrganizations && (
                <View
                  style={[
                    styles.dropdown,
                    { borderColor: theme.border },
                  ]}
                >
                  {organizations.map((organization) => (
                    <Pressable
                      key={organization.id}
                      onPress={() => {
                        setSelectedOrganizationId(organization.id);
                        setShowOrganizations(false);
                        resetForm();
                        setError('');
                      }}
                      style={styles.dropdownItem}
                    >
                      <ThemedText>
                        {organization.name}
                        {organization.id === selectedOrganizationId
                          ? '  ✓'
                          : ''}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
        </ThemedView>

        {accountTypeLoaded && !isPlatformAdmin && <ThemedView
          style={[
            styles.card,
            { borderColor: theme.border },
          ]}
        >
          <ThemedText type="subtitle">
            {editingId === null ? 'Create Department' : 'Edit Department'}
          </ThemedText>

          <View style={styles.field}>
            <ThemedText type="smallBold">Department Name *</ThemedText>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Engineering"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="words"
              editable={!submitting}
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                },
              ]}
            />
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold">Description</ThemedText>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Enter department description"
              placeholderTextColor={theme.textSecondary}
              multiline
              numberOfLines={3}
              editable={!submitting}
              style={[
                styles.input,
                styles.multilineInput,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                },
              ]}
            />
          </View>

          {!!error && (
            <View style={[styles.errorBox, { backgroundColor: theme.dangerBackground }]}>
              <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>
            </View>
          )}

          {!!feedback && (
            <View style={[styles.successBox, { backgroundColor: theme.successBackground }]}>
              <ThemedText style={{ color: theme.success }}>{feedback}</ThemedText>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={submitting || loadingOrganizations || selectedOrganizationId === null}
            onPress={handleSubmit}
            style={[
              styles.primaryButton,
              { backgroundColor: theme.primary },
              (submitting || selectedOrganizationId === null) && styles.disabled,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={theme.primaryText} />
            ) : (
              <ThemedText
                style={{ color: theme.primaryText, fontWeight: '700' }}
              >
                {editingId === null ? 'Create Department' : 'Save Changes'}
              </ThemedText>
            )}
          </Pressable>

          {editingId !== null && (
            <Pressable
              accessibilityRole="button"
              onPress={resetForm}
              style={[
                styles.secondaryButton,
                { borderColor: theme.border },
              ]}
            >
              <ThemedText>Cancel Editing</ThemedText>
            </Pressable>
          )}
        </ThemedView>}

        {isPlatformAdmin && (
          <ThemedView style={[styles.readOnlyNotice, { backgroundColor: theme.primaryMuted, borderColor: theme.border }]}>
            <ThemedText style={{ color: theme.primary, fontWeight: '700' }}>
              Platform Admin has read-only access to departments.
            </ThemedText>
          </ThemedView>
        )}

        <View style={styles.listHeading}>
          <ThemedText type="subtitle">Departments</ThemedText>

          <Pressable
            accessibilityRole="button"
            onPress={() => void loadDepartments()}
            disabled={loadingDepartments}
            style={[
              styles.secondaryButton,
              { borderColor: theme.border },
            ]}
          >
            <ThemedText>Refresh</ThemedText>
          </Pressable>
        </View>

        {loadingDepartments ? (
          <ActivityIndicator size="large" color={theme.primary} />
        ) : selectedOrganizationId === null ? (
          <ThemedText themeColor="textSecondary">
            Select an organization to view its departments.
          </ThemedText>
        ) : departments.length === 0 ? (
          <ThemedText themeColor="textSecondary">
            No departments found for this organization.
          </ThemedText>
        ) : (
          <View style={styles.departmentList}>
            {departments.map((department) => (
              <ThemedView
                key={department.id}
                style={[
                  styles.departmentCard,
                  { borderColor: theme.border },
                  width < 540 && styles.departmentCardCompact,
                ]}
              >
                <View style={styles.departmentInfo}>
                  <ThemedText type="subtitle">{department.name}</ThemedText>
                  <ThemedText themeColor="textSecondary">
                    {department.description || 'No description provided'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Department ID: {department.id}
                  </ThemedText>
                </View>

                {!isPlatformAdmin && <Pressable
                  accessibilityRole="button"
                  onPress={() => startEditing(department)}
                  style={[
                    styles.editButton,
                    {
                      borderColor: theme.border,
                      alignSelf: width < 540 ? 'flex-start' : 'auto',
                    },
                  ]}
                >
                  <ThemedText>Edit</ThemedText>
                </Pressable>}
              </ThemedView>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? fallback;
  }

  return fallback;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    padding: Spacing.four,
    gap: Spacing.four,
  },
  heading: {
    gap: Spacing.two,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  readOnlyNotice: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
  },
  field: {
    gap: Spacing.two,
  },
  selector: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdown: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  dropdownItem: {
    padding: Spacing.three,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  multilineInput: {
    minHeight: 90,
    paddingTop: Spacing.three,
    textAlignVertical: 'top',
  },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    padding: Spacing.three,
  },
  secondaryButton: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
  errorBox: {
    padding: Spacing.three,
    borderRadius: 8,
    backgroundColor: '#FEE4E2',
  },
  successBox: {
    padding: Spacing.three,
    borderRadius: 12,
    backgroundColor: '#E9F8EF',
  },
  listHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  departmentList: {
    gap: Spacing.three,
  },
  departmentCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  departmentCardCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  departmentInfo: {
    flex: 1,
    gap: Spacing.two,
  },
  editButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
