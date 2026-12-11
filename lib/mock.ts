import { normalizeBlocks, type ParseResult } from "./schedule";

/** Sample result returned when MOCK_PARSE=1, for testing the UI without an Anthropic account. */
export const MOCK_RESULT: ParseResult = {
  notes: "Sample data (MOCK_PARSE=1). Times are not read from your photo.",
  schedules: [
    {
      name: "Regular Day",
      blocks: normalizeBlocks([
        { title: "Period 1", start: "08:00", end: "08:52", kind: "class", inferred: false, confident: true },
        { title: "Period 2", start: "08:57", end: "09:49", kind: "class", inferred: false, confident: true },
        { title: "Nutrition", start: "09:49", end: "10:04", kind: "break", inferred: false, confident: true },
        { title: "Period 3", start: "10:10", end: "11:02", kind: "class", inferred: false, confident: true },
        { title: "Period 4", start: "11:07", end: "11:59", kind: "class", inferred: false, confident: false },
        { title: "Lunch", start: "11:59", end: "12:34", kind: "lunch", inferred: false, confident: true },
        { title: "Period 5", start: "12:40", end: "13:32", kind: "class", inferred: false, confident: true },
        { title: "Advisory", start: "13:37", end: "14:07", kind: "homeroom", inferred: false, confident: true },
        { title: "Period 6", start: "14:12", end: "15:04", kind: "class", inferred: false, confident: true },
      ]),
    },
    {
      name: "Minimum Day",
      blocks: normalizeBlocks([
        { title: "Period 1", start: "08:00", end: "08:35", kind: "class", inferred: false, confident: true },
        { title: "Period 2", start: "08:40", end: "09:15", kind: "class", inferred: false, confident: true },
        { title: "Period 3", start: "09:20", end: "09:55", kind: "class", inferred: false, confident: true },
        { title: "Break", start: "09:55", end: "10:10", kind: "break", inferred: false, confident: true },
        { title: "Period 4", start: "10:15", end: "10:50", kind: "class", inferred: false, confident: true },
        { title: "Period 5", start: "10:55", end: "11:30", kind: "class", inferred: false, confident: true },
        { title: "Period 6", start: "11:35", end: "12:10", kind: "class", inferred: false, confident: true },
      ]),
    },
  ],
};
