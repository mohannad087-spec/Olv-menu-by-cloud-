// تقرير بصمة الصبح للمالك والمدير. بيستخدم جدول الحضور لحساب الورديات، وبيقدّر الدخول الأول قبل اكتمال بصمة الخروج.
const OLV_MORNING_ATTENDANCE_TZ = "Asia/Amman";
const OLV_MORNING_ATTENDANCE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: OLV_MORNING_ATTENDANCE_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const OLV_MORNING_ATTENDANCE_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: OLV_MORNING_ATTENDANCE_TZ, year: "numeric", month: "2-digit", day: "2-digit",
});

function olvMorningAttendanceDay(now) {
  // نفس حدّ يوم العمل بدالة attendance_daily، الساعة 4 الفجر بتوقيت عمّان.
  const parts = OLV_MORNING_ATTENDANCE_DAY.formatToParts(now - 4 * 3600000);
  return ["year", "month", "day"].map((key) => parts.find((p) => p.type === key).value).join("-");
}

function olvClassifyMorningAttendance({ report, profiles, roster, shifts, now }) {
  const day = olvMorningAttendanceDay(now);
  const people = new Map(profiles.map((p) => [p.id, p]));
  const slots = new Map(roster.map((r) => [r.profile_id, r]));
  const graceByShift = new Map(shifts.map((s) => [s.id, s.grace_late_min]));
  const late = [], review = [], pending = [];
  let started = 0;
  for (const row of report) {
    const person = people.get(row.profile_id);
    const slot = slots.get(row.profile_id);
    const start = Date.parse(row.sched_start);
    if (!person || row.work_date !== day || slot?.is_rest || ["rest", "rest_worked"].includes(row.status) || !Number.isFinite(start) || start > now) continue;
    const punch = Date.parse(row.first_punch);
    const grace = graceByShift.get(slot ? slot.shift_id : person.default_shift_id);
    const knowsGrace = grace != null && Number.isInteger(Number(grace)) && Number(grace) >= 0;
    const afterGrace = knowsGrace && start + Number(grace) * 60000 < now;
    const provisional = row.status === "missing_exit";
    const name = String(row.full_name || "").replace(/\s+/g, " ").trim() || "موظف";
    const record = { name, start, punch, minutes: Number(row.late_min) || 0, provisional };
    started++;
    if (!Number.isFinite(punch)) {
      if (afterGrace) pending.push(record);
      continue;
    }
    if (punch > now) continue;
    if (provisional && knowsGrace && punch > start + Number(grace) * 60000) {
      record.minutes = Math.floor((punch - start) / 60000);
    }
    if (record.minutes > 120) {
      review.push(record);
    } else if (record.minutes > 0) {
      late.push(record);
    }
  }
  const byMinutes = (a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, "ar");
  late.sort(byMinutes);
  review.sort(byMinutes);
  pending.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name, "ar"));
  return { day, now, started, late, review, pending };
}

async function olvLoadMorningAttendance(db, role, now = Date.now()) {
  if (role !== "owner" && role !== "manager") throw new Error("تقرير البصمة للمالك والمدير");
  const day = olvMorningAttendanceDay(now);
  const [report, profiles, roster, shifts] = await Promise.all([
    db.rpc("attendance_report", { p_from: day, p_to: day }),
    db.from("profiles").select("id, default_shift_id").eq("is_active", true).not("device_user_id", "is", null),
    db.from("roster_days").select("profile_id, shift_id, is_rest").eq("work_date", day),
    db.from("work_shifts").select("id, grace_late_min"),
  ]);
  for (const result of [report, profiles, roster, shifts]) if (result.error) throw result.error;
  return olvClassifyMorningAttendance({ report: report.data || [], profiles: profiles.data || [], roster: roster.data || [], shifts: shifts.data || [], now });
}

function olvMorningAttendanceText(report) {
  const time = (value) => OLV_MORNING_ATTENDANCE_TIME.format(value);
  const lines = [report.day + " · حتى " + time(report.now) + " بتوقيت عمّان"];
  if (report.late.length) {
    lines.push("المتأخرين بالبصمة");
    for (const row of report.late) {
      lines.push(`• ${row.name} · دوام ${time(row.start)} · بصمة ${time(row.punch)} · ${row.minutes} دقيقة${row.provisional ? " (من أول بصمة)" : ""}`);
    }
  } else {
    lines.push(report.started ? "ما في تأخير ظاهر بالبصمات لحد هلأ." : "ما في ورديات مجدولة بلّشت بهالتقرير لحد هلأ.");
  }
  if (report.pending.length) {
    lines.push("", "بلّش دوامهم ولسه ما في بصمة دخول");
    for (const row of report.pending) lines.push(`• ${row.name} · دوام ${time(row.start)}`);
  }
  if (report.review.length) {
    lines.push("", "بصمات بدها مراجعة، الفرق فوق ساعتين");
    for (const row of report.review) lines.push(`• ${row.name} · دوام ${time(row.start)} · أول بصمة ${time(row.punch)}`);
  }
  return lines.join("\n");
}
