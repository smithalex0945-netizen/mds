"use client";

import { api, type Vehicle } from "@/lib/api";
import { canWrite, useAuth, useBranch } from "@/lib/auth";
import { ResourcePage, optionalString } from "@/components/ResourcePage";

export default function VehiclesPage() {
  const { user } = useAuth();
  const { branches, selectedBranchId } = useBranch();
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;
  return (
    <ResourcePage<Vehicle>
      eyebrow="Management"
      title="Vehicles"
      detail="Training vehicles at the selected branch. Registration numbers must be unique."
      canCreate={canWrite(user)}
      canEdit={canWrite(user)}
      reloadKey={selectedBranchId}
      fields={[
        { key: "label", label: "Label (e.g. Car 01)", required: true },
        { key: "registrationNo", label: "Registration number", required: true },
        {
          key: "branchId",
          label: "Branch",
          type: "select",
          required: true,
          options: branches.map((b) => ({ value: b.id, label: b.name })),
        },
        { key: "transmission", label: "Transmission" },
        // Stage 7 — vehicle class, dual control, fitness expiry (Forms 14/15).
        {
          key: "vehicleClass",
          label: "Vehicle class",
          type: "select",
          options: [
            { value: "LMV", label: "LMV" },
            { value: "MCWG", label: "MCWG" },
            { value: "MCWOG", label: "MCWOG" },
            { value: "HMV", label: "HMV" },
            { value: "OTHER", label: "Other" },
          ],
        },
        { key: "dualControl", label: "Dual control fitted", type: "checkbox" },
        { key: "fitnessExpiry", label: "Fitness certificate expiry", type: "date" },
        { key: "isActive", label: "Active", type: "checkbox" },
      ]}
      load={async () => (await api.vehicles({ branchId: selectedBranchId || undefined })).data}
      create={(body) => api.createVehicle(body)}
      update={(id, body) => api.updateVehicle(id, body)}
      renderRow={(vehicle) => ({
        primary: `${vehicle.label} · ${vehicle.registrationNo}`,
        secondary: `${branchName(vehicle.branchId)}${vehicle.transmission ? ` · ${vehicle.transmission}` : ""}${
          vehicle.vehicleClass ? ` · ${vehicle.vehicleClass}` : " · Class not recorded"
        }${vehicle.dualControl ? " · Dual control" : ""} · ${vehicle.isActive ? "Active" : "Inactive"}`,
      })}
      initialValues={(vehicle) => ({
        label: vehicle?.label ?? "",
        registrationNo: vehicle?.registrationNo ?? "",
        branchId: vehicle?.branchId ?? selectedBranchId,
        transmission: vehicle?.transmission ?? "",
        vehicleClass: vehicle?.vehicleClass ?? "",
        dualControl: vehicle ? String(vehicle.dualControl) : "false",
        fitnessExpiry: vehicle?.fitnessExpiry ? vehicle.fitnessExpiry.slice(0, 10) : "",
        isActive: vehicle ? String(vehicle.isActive) : "true",
      })}
      toPayload={(values, editing) =>
        editing
          ? {
              label: (values.label ?? "").trim(),
              registrationNo: (values.registrationNo ?? "").trim(),
              branchId: values.branchId,
              transmission: optionalString(values.transmission),
              vehicleClass: optionalString(values.vehicleClass),
              dualControl: values.dualControl === "true",
              fitnessExpiry: values.fitnessExpiry ? new Date(values.fitnessExpiry).toISOString() : undefined,
              isActive: values.isActive === "true",
            }
          : {
              label: (values.label ?? "").trim(),
              registrationNo: (values.registrationNo ?? "").trim(),
              branchId: values.branchId,
              transmission: optionalString(values.transmission),
              vehicleClass: optionalString(values.vehicleClass),
              dualControl: values.dualControl === "true",
              fitnessExpiry: values.fitnessExpiry ? new Date(values.fitnessExpiry).toISOString() : undefined,
            }
      }
    />
  );
}
