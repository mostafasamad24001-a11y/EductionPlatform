import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { CreateAssignmentRequest } from "@education-template/shared";
import { AssignmentForm } from "./AssignmentForm";
import { useAssignmentMutations, useAssignmentOfferingDiscovery } from "./use-assignment-management";
import { useAssignmentGate } from "./assignment-gate";
export function CreateAssignmentPage() { const { t } = useTranslation("assignments"); const gate = useAssignmentGate(); const discovery = useAssignmentOfferingDiscovery({ limit: 100, offset: 0 }); const mutations = useAssignmentMutations(); const navigate = useNavigate();
  if (discovery.isPending) return <p>{t("management.loadingOfferings")}</p>; if (!discovery.data) return <p role="alert">{t("management.offeringDiscoveryUnavailable")}</p>;
  const scopeKey = `${gate.applicationUserId}:${gate.institutionMembershipId}:${gate.institutionId}`;
  return <div className="space-y-4"><Link to="/assignments/manage"><span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("management.title")}</Link><h1 className="text-2xl font-bold">{t("management.new")}</h1><AssignmentForm key={scopeKey} timezone={discovery.data.institutionTimezone} offerings={discovery.data.offerings} pending={mutations.create.isPending} onSubmit={async (value) => { const result = await mutations.create.mutateAsync(value as CreateAssignmentRequest); await navigate(`/assignments/manage/${result.assignment.id}`); }} /></div>; }
