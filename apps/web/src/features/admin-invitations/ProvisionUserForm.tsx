import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import type authResources from "../localization/resources/en/auth.json";

type AuthCopyKey = keyof typeof authResources;

interface ProvisionUserFormProps {
  onSubmit: (data: {
    email: string;
    displayName?: string;
    roleKeys: string[];
  }) => void;
  isPending: boolean;
  error: AuthCopyKey | null;
}

const ROLE_OPTIONS = [
  { key: "student", labelKey: "role.student" },
  { key: "teacher", labelKey: "role.teacher" },
  { key: "admin", labelKey: "role.admin" },
] as const;

/**
 * Form for provisioning a new user via invitation.
 *
 * Fields: email, displayName, roleKeys (multi-select).
 * Validates: email format, required fields, at least one role.
 */
export function ProvisionUserForm({
  onSubmit,
  isPending,
  error,
}: ProvisionUserFormProps): React.JSX.Element {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<Set<string>>(new Set());
  const [validationError, setValidationError] = useState<AuthCopyKey | null>(null);

  const toggleRole = useCallback((roleKey: string) => {
    setSelectedRoles((prev) => {
      const next = new Set(prev);
      if (next.has(roleKey)) {
        next.delete(roleKey);
      } else {
        next.add(roleKey);
      }
      return next;
    });
  }, []);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setValidationError(null);

      const trimmedEmail = email.trim();
      if (!trimmedEmail) {
        setValidationError("invitations.form.emailRequired");
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setValidationError("invitations.form.emailInvalid");
        return;
      }

      if (selectedRoles.size === 0) {
        setValidationError("invitations.form.roleRequired");
        return;
      }

      onSubmit({
        email: trimmedEmail,
        displayName: displayName.trim() || undefined,
        roleKeys: Array.from(selectedRoles),
      });
    },
    [email, displayName, selectedRoles, onSubmit],
  );

  const displayError = validationError ?? error;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <label
          htmlFor="provision-email"
          className="block text-sm font-medium text-gray-700"
        >
          {t("invitations.form.emailAddress")}{" "}
          <span className="text-red-500">*</span>
        </label>
        <input
          id="provision-email"
          type="email"
          dir="ltr"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isPending}
          placeholder={t("invitations.form.emailPlaceholder")}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>

      <div>
        <label
          htmlFor="provision-display-name"
          className="block text-sm font-medium text-gray-700"
        >
          {t("invitations.form.displayName")}
        </label>
        <input
          id="provision-display-name"
          type="text"
          dir="auto"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          disabled={isPending}
          placeholder={t("invitations.form.optional")}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>

      <div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700">
            {t("invitations.form.roles")}{" "}
            <span className="text-red-500">*</span>
          </legend>
          <div className="mt-2 space-y-2">
            {ROLE_OPTIONS.map((role) => (
              <label
                key={role.key}
                className="flex items-center gap-2 text-sm text-gray-700"
              >
                <input
                  type="checkbox"
                  checked={selectedRoles.has(role.key)}
                  onChange={() => toggleRole(role.key)}
                  disabled={isPending}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                />
                {t(role.labelKey)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {displayError && (
        <p className="text-sm text-red-600" role="alert">
          {t(displayError)}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending
          ? t("invitations.form.creating")
          : t("invitations.inviteUser")}
      </button>
    </form>
  );
}
