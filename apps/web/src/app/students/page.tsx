"use client";

import { api, type Student } from "@/lib/api";
import { canWrite, useAuth, useBranch } from "@/lib/auth";
import { ResourcePage, optionalString } from "@/components/ResourcePage";

export default function StudentsPage() {
  const { user } = useAuth();
  const { branches, selectedBranchId } = useBranch();
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;
  return (
    <ResourcePage<Student>
      eyebrow="Management"
      title="Students"
      detail="Students at the selected branch. Enrol students into courses from the Courses page."
      canCreate={canWrite(user)}
      canEdit={canWrite(user)}
      reloadKey={selectedBranchId}
      fields={[
        { key: "name", label: "Name", required: true },
        {
          key: "branchId",
          label: "Branch",
          type: "select",
          required: true,
          options: branches.map((b) => ({ value: b.id, label: b.name })),
        },
        { key: "phone", label: "Phone" },
        // Stage 7 — Form 14 register fields + learner licence details.
        { key: "address", label: "Address" },
        { key: "learnerLicenceNo", label: "Learner licence no." },
        { key: "learnerLicenceIssuedAt", label: "Learner licence issued", type: "date" },
        { key: "learnerLicenceExpiry", label: "Learner licence expiry", type: "date" },
        { key: "drivingLicenceNo", label: "Driving licence no." },
      ]}
      load={async () => (await api.students({ branchId: selectedBranchId || undefined })).data}
      create={(body) => api.createStudent(body)}
      update={(id, body) => api.updateStudent(id, body)}
      renderRow={(student) => ({
        primary: student.name,
        secondary: `${branchName(student.branchId)}${student.phone ? ` · ${student.phone}` : ""}${
          student.learnerLicenceNo ? ` · LL ${student.learnerLicenceNo}` : ""
        }`,
      })}
      initialValues={(student) => ({
        name: student?.name ?? "",
        branchId: student?.branchId ?? selectedBranchId,
        phone: student?.phone ?? "",
        address: student?.address ?? "",
        learnerLicenceNo: student?.learnerLicenceNo ?? "",
        learnerLicenceIssuedAt: student?.learnerLicenceIssuedAt ? student.learnerLicenceIssuedAt.slice(0, 10) : "",
        learnerLicenceExpiry: student?.learnerLicenceExpiry ? student.learnerLicenceExpiry.slice(0, 10) : "",
        drivingLicenceNo: student?.drivingLicenceNo ?? "",
      })}
      toPayload={(values) => ({
        name: (values.name ?? "").trim(),
        branchId: values.branchId,
        phone: optionalString(values.phone),
        address: optionalString(values.address),
        learnerLicenceNo: optionalString(values.learnerLicenceNo),
        learnerLicenceIssuedAt: values.learnerLicenceIssuedAt ? new Date(values.learnerLicenceIssuedAt).toISOString() : undefined,
        learnerLicenceExpiry: values.learnerLicenceExpiry ? new Date(values.learnerLicenceExpiry).toISOString() : undefined,
        drivingLicenceNo: optionalString(values.drivingLicenceNo),
      })}
    />
  );
}
