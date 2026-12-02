
"use client";

import { useEffect, useRef, useState } from "react";

type Period = {
  name: string;
  start: string;
  end: string;
  type: "class" | "break" | "special";
};

type TimetableEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  location: string;
  description: string;
};

const STORAGE_KEY = "student-timetable-ics-v1";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const shortDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// NSW PUBLIC SCHOOL HOLIDAYS — EASTERN DIVISION

const schoolHolidays = [
  { name: "Summer holidays 2025–26", start: "2025-12-22", end: "2026-01-26" },
  { name: "Autumn holidays 2026", start: "2026-04-07", end: "2026-04-17" },
  { name: "Winter holidays 2026", start: "2026-07-06", end: "2026-07-17" },
  { name: "Spring holidays 2026", start: "2026-09-28", end: "2026-10-09" },
  { name: "Summer holidays 2026–27", start: "2026-12-18", end: "2027-01-27" },
  { name: "Autumn holidays 2027", start: "2027-04-12", end: "2027-04-23" },
  { name: "Winter holidays 2027", start: "2027-07-05", end: "2027-07-16" },
  { name: "Spring holidays 2027", start: "2027-09-27", end: "2027-10-08" },
  { name: "Summer holidays 2027–28", start: "2027-12-21", end: "2028-01-28" },
];

// STANDARD SCHOOL TIMETABLE

const standardPeriods: Period[] = [
  { name: "P0", start: "07:40", end: "08:35", type: "class" },
  { name: "P1", start: "08:40", end: "09:35", type: "class" },
  { name: "P2", start: "09:35", end: "10:28", type: "class" },
  { name: "Recess", start: "10:28", end: "10:48", type: "break" },
  { name: "P3", start: "10:48", end: "11:41", type: "class" },
  { name: "P4", start: "11:41", end: "12:34", type: "class" },
  { name: "Lunch 1", start: "12:34", end: "12:54", type: "break" },
  { name: "Lunch 2", start: "12:54", end: "13:14", type: "break" },
  { name: "P5", start: "13:14", end: "14:07", type: "class" },
  { name: "P6", start: "14:07", end: "15:00", type: "class" },
  { name: "P7", start: "15:05", end: "16:00", type: "class" },
];

// WEDNESDAY TIMETABLE

const wednesdayPeriods: Period[] = [
  { name: "P0", start: "07:40", end: "08:35", type: "class" },
  { name: "P1", start: "08:40", end: "09:28", type: "class" },
  { name: "P2", start: "09:28", end: "10:16", type: "class" },
  { name: "WLST", start: "10:16", end: "10:42", type: "special" },
  { name: "Recess", start: "10:42", end: "11:02", type: "break" },
  { name: "P3", start: "11:02", end: "11:50", type: "class" },
  { name: "Lunch 1", start: "11:50", end: "12:10", type: "break" },
  { name: "Lunch 2", start: "12:10", end: "12:30", type: "break" },
  { name: "Sport", start: "12:30", end: "14:30", type: "special" },
];

// DATE FUNCTIONS

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function isWeekend(date: Date) {
  return date.getDay() === 0 || date.getDay() === 6;
}

function getSchoolHoliday(date: Date) {
  const key = dateKey(date);

  return schoolHolidays.find(
    (holiday) => key >= holiday.start && key <= holiday.end
  );
}

function isSchoolHoliday(date: Date) {
  return Boolean(getSchoolHoliday(date));
}

function isUnavailable(date: Date) {
  return isWeekend(date) || isSchoolHoliday(date);
}

// WEEK A/B SYSTEM

// Monday 30 November 2026 is Week B.
// The cycle only advances on Mondays during school term.
// Holiday Mondays are skipped.

function getWeekLabel(date: Date) {
  const anchorMonday = new Date(2026, 10, 30);

  const targetMonday = new Date(date);
  targetMonday.setHours(0, 0, 0, 0);

  targetMonday.setDate(
    targetMonday.getDate() - ((targetMonday.getDay() + 6) % 7)
  );

  if (isSchoolHoliday(targetMonday)) {
    return "HOLIDAY PAUSE";
  }

  let activeWeekOffset = 0;
  const cursor = new Date(anchorMonday);

  if (targetMonday >= anchorMonday) {
    while (cursor < targetMonday) {
      cursor.setDate(cursor.getDate() + 7);

      if (!isSchoolHoliday(cursor)) {
        activeWeekOffset++;
      }
    }
  } else {
    while (cursor > targetMonday) {
      cursor.setDate(cursor.getDate() - 7);

      if (!isSchoolHoliday(cursor)) {
        activeWeekOffset--;
      }
    }
  }

  const isWeekB = ((activeWeekOffset % 2) + 2) % 2 === 0;

  return isWeekB ? "WEEK B" : "WEEK A";
}

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString("en-AU", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// MATCH IMPORTED EVENTS TO SCHOOL PERIODS

function eventOverlapsPeriod(
  event: TimetableEvent,
  period: Period,
  date: Date
) {
  const [startHour, startMinute] = period.start.split(":").map(Number);
  const [endHour, endMinute] = period.end.split(":").map(Number);

  const periodStart = new Date(date);
  periodStart.setHours(startHour, startMinute, 0, 0);

  const periodEnd = new Date(date);
  periodEnd.setHours(endHour, endMinute, 0, 0);

  const eventStart = new Date(event.start);
  const eventEnd = new Date(event.end);

  return eventStart < periodEnd && eventEnd > periodStart;
}

// ICS IMPORT FUNCTIONS

function parseICSDate(line: string): Date | null {
  const colon = line.indexOf(":");

  if (colon === -1) return null;

  const value = line.slice(colon + 1).trim();

  // All-day date: YYYYMMDD

  if (/^\d{8}$/.test(value)) {
    return new Date(
      Number(value.slice(0, 4)),
      Number(value.slice(4, 6)) - 1,
      Number(value.slice(6, 8))
    );
  }

  // Date-time: YYYYMMDDTHHMMSS or YYYYMMDDTHHMM

  const match = value.match(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/
  );

  if (!match) return null;

  const [, year, month, day, hour, minute, second = "00", utc] = match;

  if (utc) {
    return new Date(
      Date.UTC(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second)
      )
    );
  }

  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
}

function getICSProperty(lines: string[], property: string) {
  const line = lines.find(
    (item) =>
      item.toUpperCase().startsWith(property.toUpperCase() + ":") ||
      item.toUpperCase().startsWith(property.toUpperCase() + ";")
  );

  return line ?? "";
}

function propertyValue(line: string) {
  const colon = line.indexOf(":");

  return colon === -1 ? "" : line.slice(colon + 1).trim();
}

function unescapeICS(value: string) {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

// REMOVE PERIOD LABELS FROM IMPORTED TEACHER INFORMATION

function cleanImportedText(value: string) {
  return unescapeICS(value)
    .replace(/\s*Period\s*:\s*[A-Z0-9-]+\b/gi, "")
    .trim();
}

// EXPAND WEEKLY RECURRING EVENTS

function expandWeeklyEvent(
  start: Date,
  end: Date,
  rule: string,
  event: Omit<TimetableEvent, "id" | "start" | "end">
): TimetableEvent[] {
  const parts = Object.fromEntries(
    rule.split(";").map((part) => {
      const [key, value] = part.split("=");

      return [key.toUpperCase(), value];
    })
  );

  if (parts.FREQ !== "WEEKLY") return [];

  const dayCodes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

  const days = parts.BYDAY
    ? parts.BYDAY.split(",").map((day) => dayCodes.indexOf(day))
    : [start.getDay()];

  const interval = Math.max(1, Number(parts.INTERVAL || 1));
  const count = Number(parts.COUNT || 0);

  const until = parts.UNTIL
    ? parseICSDate("UNTIL:" + parts.UNTIL)
    : null;

  const duration = end.getTime() - start.getTime();

  const results: TimetableEvent[] = [];

  const cursor = new Date(start);
  let occurrenceCount = 0;

  const limit = new Date(start);
  limit.setFullYear(limit.getFullYear() + 1);

  while (cursor <= limit && results.length < 500) {
    const weeksFromStart = Math.floor(
      (cursor.getTime() -
        new Date(
          start.getFullYear(),
          start.getMonth(),
          start.getDate()
        ).getTime()) /
        (7 * 24 * 60 * 60 * 1000)
    );

    const isMatchingWeek =
      weeksFromStart >= 0 &&
      Math.floor(weeksFromStart / interval) * interval === weeksFromStart;

    if (
      isMatchingWeek &&
      days.includes(cursor.getDay()) &&
      cursor >= start
    ) {
      const occurrence = new Date(cursor);

      occurrence.setHours(
        start.getHours(),
        start.getMinutes(),
        start.getSeconds(),
        0
      );

      if (until && occurrence > until) break;
      if (count && occurrenceCount >= count) break;

      results.push({
        ...event,
        id: `${start.getTime()}-${results.length}`,
        start: occurrence.toISOString(),
        end: new Date(
          occurrence.getTime() + duration
        ).toISOString(),
      });

      occurrenceCount++;
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return results;
}

// MAIN ICS PARSER

function parseICS(text: string): TimetableEvent[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  const events: TimetableEvent[] = [];

  let currentEvent: string[] | null = null;

  for (const line of lines) {
    if (line.trim().toUpperCase() === "BEGIN:VEVENT") {
      currentEvent = [];
      continue;
    }

    if (line.trim().toUpperCase() === "END:VEVENT") {
      if (currentEvent) {
        const eventLines = currentEvent;

        const startLine = getICSProperty(eventLines, "DTSTART");
        const endLine = getICSProperty(eventLines, "DTEND");

        const start = parseICSDate(startLine);
        const end = parseICSDate(endLine);

        if (start && end && end > start) {
          const summary = cleanImportedText(
            propertyValue(
              getICSProperty(eventLines, "SUMMARY")
            ) || "Untitled lesson"
          );

          const location = cleanImportedText(
            propertyValue(
              getICSProperty(eventLines, "LOCATION")
            )
          );

          const description = cleanImportedText(
            propertyValue(
              getICSProperty(eventLines, "DESCRIPTION")
            )
          );

          const eventDetails = {
            title: summary,
            location,
            description,
          };

          const ruleLine = getICSProperty(eventLines, "RRULE");
          const rule = propertyValue(ruleLine);

          if (rule.startsWith("FREQ=WEEKLY")) {
            const expanded = expandWeeklyEvent(
              start,
              end,
              rule,
              eventDetails
            );

            events.push(...expanded);
          } else {
            events.push({
              id: `${start.getTime()}-${events.length}`,
              ...eventDetails,
              start: start.toISOString(),
              end: end.toISOString(),
            });
          }
        }
      }

      currentEvent = null;
      continue;
    }

    if (currentEvent) {
      currentEvent.push(line);
    }
  }

  return events.sort(
    (a, b) =>
      new Date(a.start).getTime() - new Date(b.start).getTime()
  );
}

// MAIN APP

export default function Home() {
  const today = new Date();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedDate, setSelectedDate] = useState(today);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const [displayMonth, setDisplayMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const [timetableEvents, setTimetableEvents] = useState<TimetableEvent[]>([]);
  const [uploadMessage, setUploadMessage] = useState("");

  // LOAD SAVED TIMETABLE

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved) {
        setTimetableEvents(JSON.parse(saved));
      }
    } catch {
      console.error("Could not load saved timetable.");
    }
  }, []);

  const selectedDay = weekdays[(selectedDate.getDay() + 6) % 7];

  const weekend = isWeekend(selectedDate);
  const schoolHoliday = getSchoolHoliday(selectedDate);

  const noSchool = weekend || Boolean(schoolHoliday);

  const selectedWeekStart = new Date(selectedDate);

  selectedWeekStart.setDate(
    selectedDate.getDate() -
      ((selectedDate.getDay() + 6) % 7)
  );

  const monthName = displayMonth.toLocaleDateString("en-AU", {
    month: "long",
    year: "numeric",
  });

  const firstDay = new Date(
    displayMonth.getFullYear(),
    displayMonth.getMonth(),
    1
  ).getDay();

  const daysInMonth = new Date(
    displayMonth.getFullYear(),
    displayMonth.getMonth() + 1,
    0
  ).getDate();

  const calendarDates = Array.from(
    { length: firstDay + daysInMonth },
    (_, i) => (i < firstDay ? null : i - firstDay + 1)
  );

  // EVENTS FOR SELECTED DATE

  const selectedEvents = timetableEvents.filter(
    (event) =>
      dateKey(new Date(event.start)) === dateKey(selectedDate)
  );

  // DATE SELECTION

  function selectDate(day: number) {
    const newDate = new Date(
      displayMonth.getFullYear(),
      displayMonth.getMonth(),
      day
    );

    if (isUnavailable(newDate)) return;

    setSelectedDate(newDate);
    setCalendarOpen(false);
  }

  function changeWeek(offset: number) {
    const newDate = new Date(selectedDate);

    newDate.setDate(newDate.getDate() + offset * 7);

    setSelectedDate(newDate);
  }

  function changeMonth(offset: number) {
    setDisplayMonth(
      new Date(
        displayMonth.getFullYear(),
        displayMonth.getMonth() + offset,
        1
      )
    );
  }

  // UPLOAD ICS FILE

  async function handleUpload(file?: File) {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".ics")) {
      setUploadMessage("Please select an .ics calendar file.");
      return;
    }

    try {
      const fileText = await file.text();

      const importedEvents = parseICS(fileText);

      if (importedEvents.length === 0) {
        setUploadMessage(
          "No timetable events were found. Please check that this is a valid ICS export."
        );

        return;
      }

      setTimetableEvents(importedEvents);

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(importedEvents)
      );

      setUploadMessage(
        `Successfully imported ${importedEvents.length} timetable events.`
      );
    } catch {
      setUploadMessage(
        "There was a problem reading your ICS file."
      );
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  // DELETE TIMETABLE

  function deleteTimetable() {
    if (timetableEvents.length === 0) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete your imported timetable? This cannot be undone."
    );

    if (!confirmed) return;

    setTimetableEvents([]);

    localStorage.removeItem(STORAGE_KEY);

    setUploadMessage(
      "Your imported timetable has been deleted."
    );
  }

  // SELECT APPROPRIATE DAILY PERIODS

  const periods =
    selectedDay === "Wednesday"
      ? wednesdayPeriods
      : standardPeriods;

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#f5f7fb",
        color: "#172033",
        fontFamily: "Arial, sans-serif",
        padding: "clamp(18px, 4vw, 40px)",
      }}
    >
      {/* HEADER */}

      <header style={{ marginBottom: "32px" }}>
        <p style={eyebrowStyle}>STUDENT PORTAL</p>

        <h1 style={{ fontSize: "32px", margin: 0 }}>
          Timetable
        </h1>

        <p style={{ color: "#64748b" }}></p>
      </header>

      {/* NEXT LESSON */}

      {noSchool ? (
        <section style={noSchoolStyle}>
          <p style={eyebrowStyle}>
            {schoolHoliday ? "SCHOOL HOLIDAY" : "WEEKEND"}
          </p>

          <h2 style={{ fontSize: "25px", margin: "8px 0" }}>
            {schoolHoliday
              ? schoolHoliday.name
              : "Enjoy your weekend!"}
          </h2>

          <p style={{ margin: 0 }}>
            No classes scheduled.
          </p>
        </section>
      ) : selectedEvents.length > 0 ? (
        <section style={nextLessonStyle}>
          <p style={eyebrowStyle}>NEXT LESSON</p>

          <h2 style={{ fontSize: "26px", margin: "8px 0" }}>
            {selectedEvents[0].title}
          </h2>

          <p style={{ margin: 0, opacity: 0.8 }}>
            {selectedEvents[0].location
              ? `${selectedEvents[0].location} · `
              : ""}
            {formatTime(selectedEvents[0].start)}
          </p>
        </section>
      ) : (
        <section style={nextLessonStyle}>
          <p style={eyebrowStyle}>NEXT LESSON</p>

          <h2 style={{ fontSize: "26px", margin: "8px 0" }}>
            Mathematics
          </h2>

          <p style={{ margin: 0, opacity: 0.8 }}>
            Mr Smith · Room B12 · 08:40
          </p>
        </section>
      )}

      {/* TIMETABLE */}

      <section>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div>
            <h2 style={{ marginBottom: "5px" }}>
              My timetable
            </h2>

            <p style={{ color: "#64748b", marginTop: 0 }}>
              Select a date to view your timetable.
            </p>
          </div>

          {/* CALENDAR BUTTON */}

          <div style={{ position: "relative" }}>
            <button
              onClick={() => setCalendarOpen(!calendarOpen)}
              aria-label="Open calendar"
              aria-expanded={calendarOpen}
              style={calendarButtonStyle}
            >
              📅
            </button>

            {calendarOpen && (
              <div style={calendarPopupStyle}>
                {/* MONTH NAVIGATION */}

                <div style={monthHeaderStyle}>
                  <button
                    onClick={() => changeMonth(-1)}
                    aria-label="Previous month"
                    style={monthNavStyle}
                  >
                    ‹
                  </button>

                  <strong>{monthName}</strong>

                  <button
                    onClick={() => changeMonth(1)}
                    aria-label="Next month"
                    style={monthNavStyle}
                  >
                    ›
                  </button>
                </div>

                {/* CALENDAR GRID */}

                <div style={calendarGridStyle}>
                  {shortDays.map((day) => (
                    <div
                      key={day}
                      style={calendarDayHeadingStyle}
                    >
                      {day}
                    </div>
                  ))}

                  {calendarDates.map((day, index) => {
                    if (day === null) {
                      return <div key={`blank-${index}`} />;
                    }

                    const date = new Date(
                      displayMonth.getFullYear(),
                      displayMonth.getMonth(),
                      day
                    );

                    const weekendDate = isWeekend(date);
                    const holidayDate = isSchoolHoliday(date);

                    const disabled =
                      weekendDate || holidayDate;

                    const selected =
                      dateKey(date) === dateKey(selectedDate);

                    const isToday =
                      dateKey(date) === dateKey(today);

                    return (
                      <button
                        key={day}
                        disabled={disabled}
                        onClick={() => selectDate(day)}
                        title={
                          holidayDate
                            ? getSchoolHoliday(date)?.name
                            : weekendDate
                              ? "Weekend"
                              : undefined
                        }
                        style={{
                          height: "34px",
                          borderRadius: "8px",
                          border:
                            isToday && !selected
                              ? "1px solid #2563eb"
                              : "1px solid transparent",
                          background: selected
                            ? "#2563eb"
                            : disabled
                              ? "#e2e8f0"
                              : "white",
                          color: selected
                            ? "white"
                            : disabled
                              ? "#94a3b8"
                              : "#334155",
                          cursor: disabled
                            ? "not-allowed"
                            : "pointer",
                          fontWeight: selected ? 700 : 500,
                          fontSize: "13px",
                        }}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>

                <p style={calendarHintStyle}>
                  Grey dates are weekends or school holidays.
                </p>

                <button
                  onClick={() => {
                    setSelectedDate(today);

                    setDisplayMonth(
                      new Date(
                        today.getFullYear(),
                        today.getMonth(),
                        1
                      )
                    );

                    setCalendarOpen(false);
                  }}
                  style={todayButtonStyle}
                >
                  Go to today
                </button>
              </div>
            )}
          </div>
        </div>

        {/* UPLOAD AND DELETE BUTTONS */}

        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            margin: "12px 0",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".ics,text/calendar"
            style={{ display: "none" }}
            onChange={(event) =>
              handleUpload(event.target.files?.[0])
            }
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            style={uploadButtonStyle}
          >
            <span>↑</span> Upload timetable
          </button>

          <button
            onClick={deleteTimetable}
            disabled={timetableEvents.length === 0}
            style={{
              ...deleteButtonStyle,
              opacity:
                timetableEvents.length === 0 ? 0.45 : 1,
              cursor:
                timetableEvents.length === 0
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            <span>×</span> Delete timetable
          </button>
        </div>

        {/* IMPORT STATUS */}

        {uploadMessage && (
          <p
            role="status"
            style={{
              fontSize: "13px",
              color:
                uploadMessage.startsWith("Successfully") ||
                uploadMessage.startsWith("Your imported")
                  ? "#15803d"
                  : "#b45309",
              margin: "8px 0 16px",
            }}
          >
            {uploadMessage}
          </p>
        )}

        {timetableEvents.length > 0 && (
          <p style={{ fontSize: "12px", color: "#64748b" }}>
            <strong>{timetableEvents.length}</strong>{" "}
            imported timetable events · Saved in this browser
          </p>
        )}

        {/* WEEKDAY SELECTOR */}

        <div style={weekSelectorStyle}>
          <button
            onClick={() => changeWeek(-1)}
            aria-label="Previous week"
            style={navStyle}
          >
            ‹
          </button>

          {weekdays.map((day, index) => {
            const date = new Date(selectedWeekStart);

            date.setDate(date.getDate() + index);

            const selected =
              dateKey(date) === dateKey(selectedDate);

            const holiday = isSchoolHoliday(date);

            return (
              <button
                key={day}
                disabled={holiday}
                onClick={() => setSelectedDate(date)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "12px 4px",
                  border: selected
                    ? "1px solid #2563eb"
                    : "1px solid #e2e8f0",
                  borderRadius: "10px",
                  cursor: holiday
                    ? "not-allowed"
                    : "pointer",
                  background: selected
                    ? "#2563eb"
                    : holiday
                      ? "#e2e8f0"
                      : "white",
                  color: selected
                    ? "white"
                    : holiday
                      ? "#94a3b8"
                      : "#334155",
                  fontWeight: selected ? 700 : 500,
                }}
              >
                <div style={{ fontSize: "12px" }}>
                  {day.slice(0, 3)}
                </div>

                <div
                  style={{
                    fontSize: "16px",
                    marginTop: "5px",
                  }}
                >
                  {date.getDate()}
                </div>
              </button>
            );
          })}

          <button
            onClick={() => changeWeek(1)}
            aria-label="Next week"
            style={navStyle}
          >
            ›
          </button>
        </div>

        {/* SELECTED DATE */}

        <div style={selectedDateStyle}>
          <h3 style={{ margin: 0 }}>
            {selectedDate.toLocaleDateString("en-AU", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </h3>

          <span style={weekBadgeStyle}>
            {getWeekLabel(selectedDate)}
          </span>
        </div>

        {/* TIMETABLE DISPLAY */}

        {noSchool ? (
          <div style={noSchoolStyle}>
            <div style={{ fontSize: "28px" }}>
              {schoolHoliday ? "🏖️" : "🌤️"}
            </div>

            <strong>
              {schoolHoliday
                ? schoolHoliday.name
                : "No classes scheduled"}
            </strong>

            <p
              style={{
                marginBottom: 0,
                fontSize: "14px",
              }}
            >
              {schoolHoliday
                ? "Enjoy your school holidays!"
                : "Enjoy your weekend!"}
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {periods.map((period, index) => {
              const isBreak = period.type === "break";
              const isSpecial = period.type === "special";

              // Match imported events to class and special periods.
              // Break periods are deliberately excluded.

              const matchingEvents = isBreak
                ? []
                : selectedEvents.filter((event) =>
                    eventOverlapsPeriod(
                      event,
                      period,
                      selectedDate
                    )
                  );

              // Class periods display one matching event.
              // Special periods can display multiple separate events.

              const eventsToDisplay = isSpecial
                ? matchingEvents
                : matchingEvents.slice(0, 1);

              // If there are no matching events, show the normal period.

              const displayItems =
                eventsToDisplay.length > 0
                  ? eventsToDisplay
                  : [null];

              return (
                <div
                  key={period.name}
                  style={{
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  {displayItems.map((event, eventIndex) => (
                    <article
                      key={event?.id ?? `${period.name}-${eventIndex}`}
                      style={{
                        background: isBreak
                          ? "#f1f5f9"
                          : isSpecial
                            ? "#f5f3ff"
                            : "white",
                        padding: "16px 18px",
                        borderRadius: "12px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                        borderLeft: `5px solid ${
                          isBreak
                            ? "#94a3b8"
                            : isSpecial
                              ? "#8b5cf6"
                              : "#3b82f6"
                        }`,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong>
                          {event ? event.title : period.name}
                        </strong>

                        {event?.location && (
                          <p style={eventDescriptionStyle}>
                            {event.location}
                          </p>
                        )}

                        {event?.description && (
                          <p style={eventDescriptionStyle}>
                            {event.description}
                          </p>
                        )}

                        {/* Breaks deliberately have no second line. */}

                        {!event && !isBreak && (
                          <p style={eventDescriptionStyle}>
                            {isSpecial
                              ? "Special period"
                              : "No allocated class"}
                          </p>
                        )}
                      </div>

                      <span style={eventTimeStyle}>
                        {event
                          ? `${formatTime(event.start)} – ${formatTime(event.end)}`
                          : `${period.start} – ${period.end}`}
                      </span>
                    </article>
                  ))}
                </div>
              );
            })}

            {/* ADDITIONAL IMPORTED EVENTS */}

            {selectedEvents
              .filter(
                (event) =>
                  !periods.some(
                    (period) =>
                      period.type !== "break" &&
                      eventOverlapsPeriod(
                        event,
                        period,
                        selectedDate
                      )
                  )
              )
              .map((event) => (
                <article
                  key={event.id}
                  style={eventCardStyle}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong>{event.title}</strong>

                    {event.location && (
                      <p style={eventDescriptionStyle}>
                        {event.location}
                      </p>
                    )}

                    {event.description && (
                      <p style={eventDescriptionStyle}>
                        {event.description}
                      </p>
                    )}
                  </div>

                  <span style={eventTimeStyle}>
                    {formatTime(event.start)} –{" "}
                    {formatTime(event.end)}
                  </span>
                </article>
              ))}
          </div>
        )}
      </section>
    </main>
  );
}

// STYLES

const eyebrowStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: "12px",
  fontWeight: 700,
  letterSpacing: "1.5px",
};

const nextLessonStyle: React.CSSProperties = {
  background: "#172554",
  color: "white",
  padding: "26px",
  borderRadius: "18px",
  marginBottom: "30px",
};

const noSchoolStyle: React.CSSProperties = {
  background: "#e5e7eb",
  color: "#64748b",
  padding: "30px 20px",
  borderRadius: "14px",
  textAlign: "center",
  marginBottom: "24px",
};

const calendarButtonStyle: React.CSSProperties = {
  background: "white",
  border: "1px solid #e2e8f0",
  borderRadius: "11px",
  padding: "10px 14px",
  cursor: "pointer",
  fontSize: "20px",
  boxShadow: "0 2px 5px rgba(0,0,0,0.04)",
};

const calendarPopupStyle: React.CSSProperties = {
  position: "absolute",
  right: 0,
  top: "52px",
  width: "min(300px, calc(100vw - 40px))",
  background: "white",
  border: "1px solid #e2e8f0",
  borderRadius: "16px",
  padding: "18px",
  boxShadow: "0 12px 35px rgba(0,0,0,0.14)",
  zIndex: 10,
};

const monthHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: "18px",
};

const calendarGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(7, 1fr)",
  gap: "4px",
  textAlign: "center",
};

const calendarDayHeadingStyle: React.CSSProperties = {
  fontSize: "11px",
  fontWeight: 700,
  color: "#64748b",
  paddingBottom: "8px",
};

const calendarHintStyle: React.CSSProperties = {
  fontSize: "11px",
  color: "#94a3b8",
  margin: "14px 0 0",
  textAlign: "center",
};

const todayButtonStyle: React.CSSProperties = {
  width: "100%",
  marginTop: "12px",
  padding: "9px",
  border: "none",
  borderRadius: "8px",
  background: "#eff6ff",
  color: "#2563eb",
  fontWeight: 600,
  cursor: "pointer",
};

const uploadButtonStyle: React.CSSProperties = {
  background: "#2563eb",
  color: "white",
  border: "none",
  borderRadius: "9px",
  padding: "11px 16px",
  fontWeight: 600,
  cursor: "pointer",
  fontSize: "13px",
};

const deleteButtonStyle: React.CSSProperties = {
  background: "white",
  color: "#dc2626",
  border: "1px solid #fecaca",
  borderRadius: "9px",
  padding: "11px 16px",
  fontWeight: 600,
  fontSize: "13px",
};

const weekSelectorStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  margin: "16px 0 24px",
};

const selectedDateStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: "10px",
  marginBottom: "16px",
};

const weekBadgeStyle: React.CSSProperties = {
  background: "#dbeafe",
  color: "#1d4ed8",
  padding: "7px 11px",
  borderRadius: "8px",
  fontSize: "12px",
  fontWeight: 700,
};

const eventCardStyle: React.CSSProperties = {
  background: "white",
  padding: "16px 18px",
  borderRadius: "12px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "12px",
  borderLeft: "5px solid #3b82f6",
};

const eventDescriptionStyle: React.CSSProperties = {
  color: "#64748b",
  margin: "5px 0 0",
  fontSize: "13px",
};

const eventTimeStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: "13px",
  whiteSpace: "nowrap",
};

const navStyle: React.CSSProperties = {
  background: "white",
  border: "1px solid #e2e8f0",
  borderRadius: "9px",
  padding: "10px 12px",
  cursor: "pointer",
  fontSize: "18px",
  flexShrink: 0,
};

const monthNavStyle: React.CSSProperties = {
  border: "none",
  background: "#f1f5f9",
  borderRadius: "8px",
  width: "30px",
  height: "30px",
  cursor: "pointer",
  fontSize: "20px",
  color: "#334155",
};
