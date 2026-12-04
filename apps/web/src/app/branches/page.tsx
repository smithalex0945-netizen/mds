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
      ]}
      load={async () => (await api.branches()).data}
      create={(body) => api.createBranch(body)}
      update={(id, body) => api.updateBranch(id, body)}
      renderRow={(branch) => ({ primary: branch.name, secondary: `${branch.city}${branch.address ? ` · ${branch.address}` : ""}` })}
      initialValues={(branch) => ({
        name: branch?.name ?? "",
        city: branch?.city ?? "",
        address: branch?.address ?? "",
        latitude: branch?.latitude?.toString() ?? "",
        longitude: branch?.longitude?.toString() ?? "",
      })}
      toPayload={(values) => ({
        name: (values.name ?? "").trim(),
        city: (values.city ?? "").trim(),
        address: optionalString(values.address),
        latitude: optionalNumber(values.latitude),
        longitude: optionalNumber(values.longitude),
      })}
    />
  );
}
