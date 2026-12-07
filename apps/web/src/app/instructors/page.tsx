"use client";

import { api, type Instructor } from "@/lib/api";
import { canAdmin, useAuth, useBranch } from "@/lib/auth";
import { ResourcePage, optionalNumber, optionalString } from "@/components/ResourcePage";

export default function InstructorsPage() {
  const { user } = useAuth();
  const { branches, selectedBranchId } = useBranch();
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;
  return (
    <ResourcePage<Instructor>
      eyebrow="Management"
      title="Instructors"
      detail="Instructors at the selected branch. Creating an instructor also provisions their login account."
      canCreate={canAdmin(user)}
      canEdit={canAdmin(user)}
      reloadKey={selectedBranchId}
      fields={[
        { key: "name", label: "Name", required: true },
        { key: "email", label: "Email", type: "email", required: true, createOnly: true },
        { key: "password", label: "Initial password (min 8 chars)", type: "password", required: true, createOnly: true },
        {
          key: "branchId",
          label: "Branch",
          type: "select",
          required: true,
          options: branches.map((b) => ({ value: b.id, label: b.name })),
        },
        { key: "licenceNumber", label: "Licence number" },
        { key: "licenceExpiry", label: "Licence expiry", type: "date" },
        // Stage 7 — issuing RTO, licence class taught, experience (Forms 14/15).
        { key: "licenceIssuingAuthority", label: "Licence issuing authority (RTO)" },
        {
          key: "licenceClass",
          label: "Licence class taught",
          type: "select",
          options: [
            { value: "LMV", label: "LMV" },
            { value: "MCWG", label: "MCWG" },
            { value: "MCWOG", label: "MCWOG" },
            { value: "HMV", label: "HMV" },
            { value: "OTHER", label: "Other" },
          ],
        },
        { key: "experienceYears", label: "Experience (years)", type: "number" },
      ]}
      load={async () => (await api.instructors({ branchId: selectedBranchId || undefined })).data}
      create={(body) => api.createInstructor(body)}
      update={(id, body) => api.updateInstructor(id, body)}
      renderRow={(instructor) => ({
        primary: instructor.name,
        secondary: `${branchName(instructor.branchId)}${instructor.email ? ` · ${instructor.email}` : ""}${
          instructor.licenceNumber ? ` · Licence ${instructor.licenceNumber}` : ""
        }${instructor.experienceYears != null ? ` · ${instructor.experienceYears} yrs exp` : ""}`,
      })}
      initialValues={(instructor) => ({
        name: instructor?.name ?? "",
        email: instructor?.email ?? "",
        password: "",
        branchId: instructor?.branchId ?? selectedBranchId,
        licenceNumber: instructor?.licenceNumber ?? "",
        licenceExpiry: instructor?.licenceExpiry ? instructor.licenceExpiry.slice(0, 10) : "",
        licenceIssuingAuthority: instructor?.licenceIssuingAuthority ?? "",
        licenceClass: instructor?.licenceClass ?? "",
        experienceYears: instructor?.experienceYears?.toString() ?? "",
      })}
      toPayload={(values, editing) =>
        editing
          ? {
              name: (values.name ?? "").trim(),
              branchId: values.branchId,
              licenceNumber: optionalString(values.licenceNumber),
              licenceExpiry: values.licenceExpiry ? new Date(values.licenceExpiry).toISOString() : undefined,
              licenceIssuingAuthority: optionalString(values.licenceIssuingAuthority),
              licenceClass: optionalString(values.licenceClass),
              experienceYears: optionalNumber(values.experienceYears),
            }
          : {
              name: (values.name ?? "").trim(),
              email: (values.email ?? "").trim(),
              password: values.password,
              branchId: values.branchId,
              licenceNumber: optionalString(values.licenceNumber),
              licenceExpiry: values.licenceExpiry ? new Date(values.licenceExpiry).toISOString() : undefined,
              licenceIssuingAuthority: optionalString(values.licenceIssuingAuthority),
              licenceClass: optionalString(values.licenceClass),
              experienceYears: optionalNumber(values.experienceYears),
            }
      }
    />
  );
}
