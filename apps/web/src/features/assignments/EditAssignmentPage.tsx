import { Link, useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { PatchAssignmentRequest } from "@education-template/shared";
import { AssignmentForm } from "./AssignmentForm";
import { useAssignmentMutations, useManagedAssignment } from "./use-assignment-management";
import { useAssignmentGate } from "./assignment-gate";
export function EditAssignmentPage() { const { t } = useTranslation("assignments"); const gate = useAssignmentGate(); const { assignmentId = "" } = useParams(); const query = useManagedAssignment(assignmentId); const mutations = useAssignmentMutations(); const navigate = useNavigate();
  if (query.isPending) return <p>{t("detail.loading")}</p>; if (!query.data) return <p role="alert">{t("detail.loadError")}</p>;
  const scopeKey = `${gate.applicationUserId}:${gate.institutionMembershipId}:${gate.institutionId}:${assignmentId}`;
  return <div className="space-y-4"><Link to={`/assignments/manage/${assignmentId}`}><span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("detail.backToDetail")}</Link><h1 className="text-2xl font-bold">{t("detail.editTitle")}</h1><AssignmentForm key={scopeKey} timezone={query.data.institutionTimezone} existing={query.data.assignment} pending={mutations.update.isPending} onSubmit={async (value) => { await mutations.update.mutateAsync({ id: assignmentId, input: value as PatchAssignmentRequest }); await navigate(`/assignments/manage/${assignmentId}`); }} /></div>; }
