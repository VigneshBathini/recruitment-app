
import { useEffect, useState } from "react";
import api from "@/services/api";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Alert } from '@/components/app-alert';
import { reportValidationError } from '@/utils/validation';
import { router, useLocalSearchParams } from "expo-router";
import { createUser } from '@/services/user.service';
import { getAccountType } from '@/services/token.service';
import { getManagedOrganizations, type Organization } from '@/services/organizations';
import axios from "axios";
import { useTheme } from '@/hooks/use-theme';

type Role = {
  id: number;
  name: string;
  description: string | null;
};

type Department = {
  id: number;
  name: string;
};

type Option = {
  label: string;
  value: number | null;
};

function CustomDropdown({
  label,
  placeholder,
  options,
  value,
  onChange,
  colors,
}: {
  label: string;
  placeholder: string;
  options: Option[];
  value: number | null;
  onChange: (value: number | null) => void;
  colors: {
    text: string;
    secondaryText: string;
    border: string;
    inputBackground: string;
    selectedBackground: string;
  };
}) {
  const [open, setOpen] = useState(false);

  const selectedOption = options.find(
    (option) => option.value === value
  );

  return (
    <View style={styles.fieldContainer}>
      <Text style={[styles.label, { color: colors.text }]}>
        {label}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((previous) => !previous)}
        style={[
          styles.dropdownTrigger,
          {
            backgroundColor: colors.inputBackground,
            borderColor: colors.border,
          },
        ]}
      >
        <Text
          style={{
            color: selectedOption
              ? colors.text
              : colors.secondaryText,
            flex: 1,
          }}
        >
          {selectedOption?.label ?? placeholder}
        </Text>

        <Text style={{ color: colors.text }}>
          {open ? "▲" : "▼"}
        </Text>
      </Pressable>

      {open && (
        <View
          style={[
            styles.dropdownMenu,
            {
              backgroundColor: colors.inputBackground,
              borderColor: colors.border,
            },
          ]}
        >
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            style={styles.dropdownScroll}
          >
            {options.map((option) => {
              const selected = option.value === value;

              return (
                <Pressable
                  key={String(option.value)}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.dropdownOption,
                    selected && {
                      backgroundColor: colors.selectedBackground,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.text,
                      fontWeight: selected ? "600" : "400",
                      flex: 1,
                    }}
                  >
                    {option.label}
                  </Text>

                  {selected && (
                    <Text style={{ color: colors.text }}>✓</Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

export default function CreateUserScreen() {
  const params = useLocalSearchParams<{ organizationId?: string }>();
  const routeOrganizationId = Number(params.organizationId);
  const theme = useTheme();
  const { width } = useWindowDimensions();

  const colors = {
    background: theme.background,
    card: theme.backgroundElement,
    text: theme.text,
    secondaryText: theme.textSecondary,
    border: theme.border,
    inputBackground: theme.backgroundElement,
    selectedBackground: theme.primaryMuted,
    primary: theme.primary,
    primaryText: theme.primaryText,
    errorBackground: theme.dangerBackground,
    errorText: theme.danger,
  };

  const [roles, setRoles] = useState<Role[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState<number | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);

  const [roleId, setRoleId] = useState<number | null>(null);
  const [departmentId, setDepartmentId] = useState<number | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [organizationId, setOrganizationId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadFormData() {
      try {
        setLoadError("");

        const [managedOrganizations, accountType] = await Promise.all([
          getManagedOrganizations(),
          getAccountType(),
        ]);
        if (managedOrganizations.length === 0) throw new Error('Create an organization before adding users.');
        const platformAdmin = accountType === 'platform_admin';
        const routeOrganizationExists = managedOrganizations.some((org) => org.id === routeOrganizationId);
        const selectedOrgId = platformAdmin
          ? (routeOrganizationExists ? routeOrganizationId : null)
          : managedOrganizations[0].id;
        const [rolesResponse, departmentsResponse] = selectedOrgId === null
          ? [null, null]
          : await Promise.all([
              api.get<{ success: boolean; data: Role[] }>(`/roles?organizationId=${selectedOrgId}`),
              api.get<{ success: boolean; data: Department[] }>(`/departments/${selectedOrgId}`),
            ]);
        if (selectedOrgId !== null && (!rolesResponse?.data.success || !departmentsResponse?.data.success)) throw new Error("Unable to load roles or departments.");
        if (!cancelled) {
          setOrganizationId(selectedOrgId);
          setOrganizations(managedOrganizations);
          setSelectedOrganizationId(selectedOrgId);
          setIsPlatformAdmin(platformAdmin);
          setRoles(rolesResponse?.data.data ?? []);
          setDepartments(departmentsResponse?.data.data ?? []);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Failed to load form data."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadFormData();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreateUser() {
  if (organizationId === null) {
    reportValidationError('Choose an organization before creating a user.');
    return;
  }
  if (!firstName.trim()) {
    reportValidationError('Enter the first name.');
    return;
  }

  if (!email.trim()) {
    reportValidationError('Enter the email address.');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    reportValidationError('Enter a valid email address.');
    return;
  }

  if (password.length < 8) {
    reportValidationError('Password must contain at least 8 characters.');
    return;
  }
  if (password !== confirmPassword) {
    reportValidationError('Passwords do not match. Please re-enter the temporary password.');
    return;
  }

  if (roleId === null) {
    reportValidationError('Select a role.');
    return;
  }

  setSaving(true);

  try {
    await createUser({
      organization_id: organizationId ?? 0,
      role_id: roleId,
      department_id: departmentId,
      first_name: firstName.trim(),
      last_name: lastName.trim() || null,
      email: email.trim().toLowerCase(),
      password,
    });

    Alert.alert('Success', 'User created successfully.', [
      {
        text: 'OK',
        onPress: () => router.replace('/users' as any),
      },
    ]);
  } catch (error) {
    let message = 'Something went wrong.';

    if (axios.isAxiosError(error)) {
      message =
        error.response?.data?.message ??
        error.message ??
        'Unable to create user.';
    } else if (error instanceof Error) {
      message = error.message;
    }

    Alert.alert('Create User Failed', message);
  } finally {
    setSaving(false);
  }
  }

  async function handleSelectOrganization(organizationId: number | null) {
    setSelectedOrganizationId(organizationId);
    setOrganizationId(organizationId);
    setRoleId(null);
    setDepartmentId(null);
    setRoles([]);
    setDepartments([]);
    if (organizationId === null) return;
    try {
      setLoadError('');
      const [rolesResponse, departmentsResponse] = await Promise.all([
        api.get<{ success: boolean; data: Role[] }>(`/roles?organizationId=${organizationId}`),
        api.get<{ success: boolean; data: Department[] }>(`/departments/${organizationId}`),
      ]);
      setRoles(rolesResponse.data.data);
      setDepartments(departmentsResponse.data.data);
    } catch (error) {
      setLoadError(axios.isAxiosError(error) ? error.response?.data?.message ?? 'Unable to load departments.' : 'Unable to load departments.');
    }
  }

  if (loading) {
    return (
      <View
        style={[
          styles.center,
          { backgroundColor: colors.background },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text
          style={[styles.helper, { color: colors.secondaryText }]}
        >
          Loading roles and departments...
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.container,
        { paddingHorizontal: width < 400 ? 16 : 24 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.heading, { color: colors.text }]}>
        Create User
      </Text>

      <Text style={[styles.subtitle, { color: colors.secondaryText }]}>
        Add a member to your organization.
      </Text>

      <View
        style={[
          styles.formCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
      {!!loadError && (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: colors.errorBackground },
          ]}
        >
          <Text style={{ color: colors.errorText }}>
            {loadError}
          </Text>

          <Pressable
            onPress={() => router.replace("/create-user" as any)}
            style={styles.retryButton}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              Reload screen
            </Text>
          </Pressable>
        </View>
      )}

      <Text style={[styles.label, { color: colors.text }]}>
        First Name *
      </Text>
      <TextInput
        value={firstName}
        onChangeText={setFirstName}
        placeholder="Enter first name"
        placeholderTextColor={colors.secondaryText}
        autoCapitalize="words"
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.inputBackground,
            borderColor: colors.border,
          },
        ]}
      />

      <Text style={[styles.label, { color: colors.text }]}>
        Last Name
      </Text>
      <TextInput
        value={lastName}
        onChangeText={setLastName}
        placeholder="Enter last name"
        placeholderTextColor={colors.secondaryText}
        autoCapitalize="words"
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.inputBackground,
            borderColor: colors.border,
          },
        ]}
      />

      <Text style={[styles.label, { color: colors.text }]}>
        Email *
      </Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Enter email address"
        placeholderTextColor={colors.secondaryText}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.inputBackground,
            borderColor: colors.border,
          },
        ]}
      />

      <Text style={[styles.label, { color: colors.text }]}>
        Temporary Password *
      </Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Minimum 8 characters"
        placeholderTextColor={colors.secondaryText}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.inputBackground,
            borderColor: colors.border,
          },
        ]}
      />

      <Text style={[styles.label, { color: colors.text }]}>Confirm Temporary Password *</Text>
      <TextInput
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Re-enter temporary password"
        placeholderTextColor={colors.secondaryText}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: colors.text, backgroundColor: colors.inputBackground, borderColor: colors.border }]}
      />

      {isPlatformAdmin && (
        <CustomDropdown
          label="Organization *"
          placeholder="Select an organization"
          options={organizations.map((organization) => ({ label: organization.name, value: organization.id }))}
          value={selectedOrganizationId}
          onChange={(value) => void handleSelectOrganization(value)}
          colors={colors}
        />
      )}

      <CustomDropdown
  label="Role *"
  placeholder="Select a role"
  options={roles
    .filter((role) => role.name !== "Organization Admin")
    .map((role) => ({
      label: role.name,
      value: role.id,
    }))}
  value={roleId}
  onChange={setRoleId}
  colors={colors}
/>

      <CustomDropdown
        label="Department"
        placeholder="No department"
        options={[
          { label: "No department", value: null },
          ...departments.map((department) => ({
            label: department.name,
            value: department.id,
          })),
        ]}
        value={departmentId}
        onChange={setDepartmentId}
        colors={colors}
      />

      <Pressable
        onPress={handleCreateUser}
        disabled={saving || !!loadError || organizationId === null}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.primary },
          (pressed || saving || !!loadError || organizationId === null) &&
            styles.buttonDisabled,
        ]}
      >
        {saving ? (
          <ActivityIndicator color={colors.primaryText} />
        ) : (
          <Text style={[styles.buttonText, { color: colors.primaryText }]}>
            Create User
          </Text>
        )}
      </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 28,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    paddingBottom: 48,
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  heading: {
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 8,
  },

  subtitle: {
    fontSize: 15,
    marginBottom: 20,
  },

  formCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 20,
    gap: 2,
  },

  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
    marginTop: 16,
  },

  fieldContainer: {
    marginTop: 16,
  },

  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },

  dropdownTrigger: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  dropdownMenu: {
    marginTop: 4,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
    zIndex: 10,
    elevation: 4,
  },

  dropdownScroll: {
    maxHeight: 220,
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  button: {
    marginTop: 28,
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
  },

  buttonDisabled: {
    opacity: 0.6,
  },

  buttonText: {
    fontSize: 16,
    fontWeight: "600",
  },

  helper: {
    marginTop: 12,
  },

  errorBox: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },

  retryButton: {
    marginTop: 10,
    alignSelf: "flex-start",
  },
});
