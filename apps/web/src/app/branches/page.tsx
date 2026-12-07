"use client";

import { api, type Branch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ResourcePage, optionalNumber, optionalString } from "@/components/ResourcePage";

export default function BranchesPage() {
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";
  return (
    <ResourcePage<Branch>
      eyebrow="Management"
      title="Branches"
      detail="Branch records from the API. Only the owner can create or edit branches."
      canCreate={isOwner}
      canEdit={isOwner}
      fields={[
        { key: "name", label: "Branch name", required: true },
        { key: "city", label: "City", required: true },
        { key: "address", label: "Address" },
        { key: "latitude", label: "Latitude", type: "number", step: "any" },
        { key: "longitude", label: "Longitude", type: "number", step: "any" },
        // Stage 7 — Form 11 school licence + premises (RTO data foundation).
        { key: "schoolLicenceNo", label: "School licence no. (Form 11)" },
        { key: "schoolLicenceIssuingAuthority", label: "Licence issuing authority (RTO)" },
        { key: "schoolLicenceIssuedAt", label: "Licence issued", type: "date" },
        { key: "schoolLicenceExpiry", label: "Licence expiry", type: "date" },
        {
          key: "premisesOwnership",
          label: "Premises ownership",
          type: "select",
          options: [
            { value: "OWNED", label: "Owned" },
            { value: "LEASED", label: "Leased" },
          ],
        },
        { key: "premisesAreaSqFt", label: "Premises area (sq ft)", type: "number", step: "any" },
        { key: "classroomCapacity", label: "Classroom capacity", type: "number" },
      ]}
      load={async () => (await api.branches()).data}
      create={(body) => api.createBranch(body)}
      update={(id, body) => api.updateBranch(id, body)}
      renderRow={(branch) => ({
        primary: branch.name,
        secondary: `${branch.city}${branch.address ? ` · ${branch.address}` : ""}${
          branch.schoolLicenceNo ? ` · Licence ${branch.schoolLicenceNo}` : " · Licence not recorded"
        }`,
      })}
      initialValues={(branch) => ({
        name: branch?.name ?? "",
        city: branch?.city ?? "",
        address: branch?.address ?? "",
        latitude: branch?.latitude?.toString() ?? "",
        longitude: branch?.longitude?.toString() ?? "",
        schoolLicenceNo: branch?.schoolLicenceNo ?? "",
        schoolLicenceIssuingAuthority: branch?.schoolLicenceIssuingAuthority ?? "",
        schoolLicenceIssuedAt: branch?.schoolLicenceIssuedAt ? branch.schoolLicenceIssuedAt.slice(0, 10) : "",
        schoolLicenceExpiry: branch?.schoolLicenceExpiry ? branch.schoolLicenceExpiry.slice(0, 10) : "",
        premisesOwnership: branch?.premisesOwnership ?? "",
        premisesAreaSqFt: branch?.premisesAreaSqFt?.toString() ?? "",
        classroomCapacity: branch?.classroomCapacity?.toString() ?? "",
      })}
      toPayload={(values) => ({
        name: (values.name ?? "").trim(),
        city: (values.city ?? "").trim(),
        address: optionalString(values.address),
        latitude: optionalNumber(values.latitude),
        longitude: optionalNumber(values.longitude),
        schoolLicenceNo: optionalString(values.schoolLicenceNo),
        schoolLicenceIssuingAuthority: optionalString(values.schoolLicenceIssuingAuthority),
        schoolLicenceIssuedAt: values.schoolLicenceIssuedAt ? new Date(values.schoolLicenceIssuedAt).toISOString() : undefined,
        schoolLicenceExpiry: values.schoolLicenceExpiry ? new Date(values.schoolLicenceExpiry).toISOString() : undefined,
        premisesOwnership: optionalString(values.premisesOwnership),
        premisesAreaSqFt: optionalNumber(values.premisesAreaSqFt),
        classroomCapacity: optionalNumber(values.classroomCapacity),
      })}
    />
  );
}
