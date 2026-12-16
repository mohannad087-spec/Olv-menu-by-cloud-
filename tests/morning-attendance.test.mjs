import test from "node:test";
import assert from "node:assert/strict";
import { fakeDb, loadBrowserScripts } from "./helpers.mjs";

const T = loadBrowserScripts("morning-attendance.js");
const day = "2026-12-16";
const now = Date.parse(day + "T08:00:00Z");
const entry = (id, props) => ({ profile_id: id, full_name: id, work_date: day, sched_start: day+"T04:00:00Z", ...props });
const profile = (id) => ({ id, default_shift_id: "normal" });

test("تقرير الصبح بيفرّق بين التأخير من أول بصمة، اللي لسه ما بصم، وحالة بدها مراجعة", async () => {
  const report = [
    entry("زيد", { status:"late", first_punch:day+"T04:22:00Z", late_min:22 }),
    entry("ريم", { status:"missing_exit", first_punch:day+"T04:13:00Z", late_min:0 }),
    entry("سارة", { status:"missing_exit", first_punch:day+"T04:15:00Z", late_min:0 }),
    entry("مروان", { status:"scheduled", first_punch:null }),
    entry("علي", { status:"missing_exit", first_punch:day+"T07:15:00Z", late_min:0 }),
    entry("راحة", { status:"rest_worked", first_punch:day+"T04:55:00Z", late_min:60 }),
    entry("مسائي", { status:"scheduled", sched_start:day+"T13:00:00Z" }),
    entry("حساب موقوف", { status:"late", first_punch:day+"T04:25:00Z", late_min:25 }),
  ];
  const db = fakeDb({
    profiles: { data: ["زيد","ريم","سارة","مروان","علي","راحة","مسائي"].map(profile) },
    roster_days: { data: [{ profile_id:"ريم", shift_id:"special" }] },
    work_shifts: { data: [{ id:"normal", grace_late_min:15 },{ id:"special", grace_late_min:10 }] },
  });
  db.rpc = async (name,args) => {
    assert.equal(name,"attendance_report");
    assert.equal(args.p_from,day);
    assert.equal(args.p_to,day);
    return {data:report};
  };
  const result = await T.olvLoadMorningAttendance(db,"manager",now);
  assert.deepEqual(Array.from(result.late,r=>[r.name,r.minutes,r.provisional]),[["زيد",22,false],["ريم",13,true]]);
  assert.deepEqual(Array.from(result.pending,r=>r.name),["مروان"]);
  assert.deepEqual(Array.from(result.review,r=>r.name),["علي"]);
  assert.match(T.olvMorningAttendanceText(result),/ريم · دوام 07:00 · بصمة 07:13 · 13 دقيقة \(من أول بصمة\)/);
});

test("يوم البصمة بيتبدل الساعة ٤ بتوقيت عمّان والقراءة للمالك والمدير", async () => {
  assert.equal(T.olvMorningAttendanceDay(Date.parse(day+"T00:59:59Z")),"2026-12-15");
  assert.equal(T.olvMorningAttendanceDay(Date.parse(day+"T01:00:00Z")),day);
  await assert.rejects(() => T.olvLoadMorningAttendance(null,"staff",now),/للمالك والمدير/);
});
