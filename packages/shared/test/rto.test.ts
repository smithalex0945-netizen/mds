import assert from "node:assert/strict";
import test from "node:test";
import {
  BRANCH_RTO_FIELDS,
  isRecorded,
  missingFields,
  rtoCompleteness,
} from "../src/rto.ts";

test("isRecorded treats null, undefined, and blank strings as missing", () => {
  assert.equal(isRecorded(null), false);
  assert.equal(isRecorded(undefined), false);
  assert.equal(isRecorded(""), false);
  assert.equal(isRecorded("   "), false);
  assert.equal(isRecorded("KA51/DL/2024/0001"), true);
  assert.equal(isRecorded(0), true);
  assert.equal(isRecorded(false), true);
});

test("missingFields lists only unrecorded RTO fields, in required order", () => {
  const record = {
    schoolLicenceNo: "KA51/DL/2024/0001",
    schoolLicenceIssuingAuthority: "RTO Belagavi",
    schoolLicenceIssuedAt: "2024-04-01T00:00:00.000Z",
    schoolLicenceExpiry: null,
    premisesOwnership: null,
    premisesAreaSqFt: null,
    classroomCapacity: null,
  };
  assert.deepEqual(missingFields(record, BRANCH_RTO_FIELDS), [
    "schoolLicenceExpiry",
    "premisesOwnership",
    "premisesAreaSqFt",
    "classroomCapacity",
  ]);
  assert.deepEqual(missingFields({ ...record, schoolLicenceExpiry: "2029-01-01T00:00:00.000Z" }, ["schoolLicenceExpiry"]), []);
});

test("rtoCompleteness reports complete only when nothing is missing", () => {
  assert.deepEqual(rtoCompleteness({}, ["a", "b"]), { missingFields: ["a", "b"], complete: false });
  assert.deepEqual(rtoCompleteness({ a: 1, b: "x" }, ["a", "b"]), { missingFields: [], complete: true });
});
