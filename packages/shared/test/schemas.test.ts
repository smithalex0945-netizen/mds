import assert from "node:assert/strict";
import test from "node:test";
import {
  GpsBatchSchema,
  LessonCreateSchema,
  LoginSchema,
  PaginationQuerySchema,
  StartLessonSessionSchema,
} from "../src/schemas.ts";

const validPoint = {
  seq: 0,
  timestamp: "2026-12-04T10:00:00.000Z",
  latitude: 15.85,
  longitude: 74.5,
  accuracyMeters: 5,
};

test("GPS batch schema enforces batch size and coordinate ranges", () => {
  assert.equal(GpsBatchSchema.safeParse({ sessionId: "s1", points: [validPoint] }).success, true);
  assert.equal(GpsBatchSchema.safeParse({ sessionId: "s1", points: [] }).success, false);
  assert.equal(
    GpsBatchSchema.safeParse({ sessionId: "s1", points: [{ ...validPoint, latitude: 91 }] }).success,
    false,
  );
  assert.equal(
    GpsBatchSchema.safeParse({ sessionId: "s1", points: [{ ...validPoint, seq: -1 }] }).success,
    false,
  );
  const tooMany = Array.from({ length: 1001 }, (_, i) => ({ ...validPoint, seq: i }));
  assert.equal(GpsBatchSchema.safeParse({ sessionId: "s1", points: tooMany }).success, false);
});

test("lesson create schema rejects endsAt at or before startsAt", () => {
  const base = {
    branchId: "b1",
    instructorId: "i1",
    studentId: "s1",
    vehicleId: "v1",
    startsAt: "2026-12-05T04:30:00.000Z",
    endsAt: "2026-12-05T05:30:00.000Z",
  };
  assert.equal(LessonCreateSchema.safeParse(base).success, true);
  assert.equal(LessonCreateSchema.safeParse({ ...base, endsAt: base.startsAt }).success, false);
  assert.equal(
    LessonCreateSchema.safeParse({ ...base, endsAt: "2026-12-05T04:00:00.000Z" }).success,
    false,
  );
});

test("login, pagination, and session-start schemas guard client payloads", () => {
  assert.equal(LoginSchema.safeParse({ email: "a@b.com", password: "secret" }).success, true);
  assert.equal(LoginSchema.safeParse({ email: "not-an-email", password: "secret" }).success, false);
  assert.equal(LoginSchema.safeParse({ email: "a@b.com", password: "" }).success, false);

  const page = PaginationQuerySchema.parse({});
  assert.equal(page.page, 1);
  assert.equal(page.pageSize, 20);
  assert.equal(PaginationQuerySchema.safeParse({ pageSize: 101 }).success, false);

  assert.equal(
    StartLessonSessionSchema.safeParse({ lessonId: "l1", studentCheckInCode: "123456" }).success,
    true,
  );
  assert.equal(
    StartLessonSessionSchema.safeParse({ lessonId: "l1", studentCheckInCode: "12" }).success,
    false,
  );
});
