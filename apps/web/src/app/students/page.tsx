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
      ]}
      load={async () => (await api.students({ branchId: selectedBranchId || undefined })).data}
      create={(body) => api.createStudent(body)}
      update={(id, body) => api.updateStudent(id, body)}
      renderRow={(student) => ({
        primary: student.name,
        secondary: `${branchName(student.branchId)}${student.phone ? ` · ${student.phone}` : ""}`,
      })}
      initialValues={(student) => ({
        name: student?.name ?? "",
        branchId: student?.branchId ?? selectedBranchId,
        phone: student?.phone ?? "",
      })}
      toPayload={(values) => ({
        name: (values.name ?? "").trim(),
        branchId: values.branchId,
        phone: optionalString(values.phone),
      })}
    />
  );
}
