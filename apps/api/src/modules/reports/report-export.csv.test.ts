import { describe, expect, it, vi } from "vitest";
import {
  createCsvStream,
  REPORT_EXPORT_CSV_LIMITS,
  ReportExportTooLargeError,
  type CsvCell,
  type CsvTable,
} from "./report-export.csv.js";
import { projectGradeReport } from "./report-export.projections.js";

async function streamText(stream: AsyncIterable<Buffer>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function csvTable(
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[],
): CsvTable {
  return { headers, rowCount: rows.length, rows: () => rows };
}

describe("bounded CSV export", () => {
  it("writes UTF-8 BOM, RFC-style quoted text, CRLF records, Arabic, nulls, and numeric cells", async () => {
    const result = createCsvStream(
      csvTable(
        ["Name", "Score", "Empty"],
        [
          ['علي, "حسن"\nالطالب', -12.5, null],
          ["Normal", 0, ""],
        ],
      ),
      { maxRows: 10, maxColumns: 10 },
    );

    const text = await streamText(result.body);
    expect(text).toBe(
      '\uFEFF"Name","Score","Empty"\r\n"علي, ""حسن""\nالطالب",-12.5,\r\n"Normal",0,""\r\n',
    );
    expect(Buffer.byteLength(text, "utf8")).toBe(result.contentLength);
  });

  it("neutralizes formula-like text without changing typed negative numbers", async () => {
    const result = createCsvStream(
      csvTable(
        ["Text", "Number"],
        [
          ["=1+1", -2],
          ["\t=HYPERLINK(\"https://example.invalid\")", 0],
          ["  +command", null],
          ["\u00A0=command", null],
          ["-3", 3],
        ],
      ),
      { maxRows: 10, maxColumns: 10 },
    );

    const text = await streamText(result.body);
    expect(text).toContain("\"'=1+1\",-2");
    expect(text).toContain("\"'\t=HYPERLINK(\"\"https://example.invalid\"\")\",0");
    expect(text).toContain("\"'  +command\",");
    expect(text).toContain("\"'\u00A0=command\"");
    expect(text).toContain("\"'-3\",3");
  });

  it("exports a released zero grade as numeric zero and a missing grade as blank", async () => {
    const report = {
      reportKey: "grades" as const,
      effectiveContext: {
        academicYear: {
          id: "11111111-1111-1111-1111-111111111111",
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: "22222222-2222-2222-2222-222222222222",
          name: "Term 1",
          startDate: "2026-01-01",
          endDate: "2026-06-30",
        },
        timezone: "UTC",
      },
      appliedFilters: {
        subjectOfferingId: "33333333-3333-3333-3333-333333333333",
      },
      sort: { field: "rowId" as const, direction: "asc" as const },
      generatedAt: "2026-10-24T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Mathematics", termName: "Term 1" },
      items: [
        {
          rowId: "enrollment-1",
          studentName: "Zero",
          gradeItems: [{
            gradeItemId: "44444444-4444-4444-4444-444444444444",
            gradeItemName: "Quiz",
            maxPoints: "100.00",
            points: "0.00",
            percentage: 0,
          }],
          overall: { earnedPoints: 0, maxPoints: 100, percentage: 0 },
        },
        {
          rowId: "enrollment-2",
          studentName: "Not graded",
          gradeItems: [{
            gradeItemId: "44444444-4444-4444-4444-444444444444",
            gradeItemName: "Quiz",
            maxPoints: "100.00",
            points: null,
            percentage: null,
          }],
          overall: null,
        },
      ],
      limit: 20,
      offset: 0,
      hasMore: false,
    } as Parameters<typeof projectGradeReport>[0];
    const projection = projectGradeReport(report, "en", 128);
    const csv = createCsvStream(projection.table, { maxRows: 1_000, maxColumns: 128 });
    const text = await streamText(csv.body);

    expect(text).toContain('"Zero",0,100,0,0,100,0');
    expect(text).toContain('"Not graded",,100,,,,');
  });

  it("rejects an oversized report before returning a stream", () => {
    expect(() =>
      createCsvStream(
        csvTable(["Name"], [["one"], ["two"]]),
        { maxRows: 1, maxColumns: 1 },
      ),
    ).toThrow(ReportExportTooLargeError);
    expect(() =>
      createCsvStream(
        csvTable(["one", "two"], []),
        { maxRows: 10, maxColumns: 1 },
      ),
    ).toThrow(ReportExportTooLargeError);
    expect(() =>
      createCsvStream(
        csvTable(
          ["Name"],
          [["x".repeat(REPORT_EXPORT_CSV_LIMITS.maxCellBytes + 1)]],
        ),
        { maxRows: 1, maxColumns: 1 },
      ),
    ).toThrow(ReportExportTooLargeError);
  });

  it("rejects total output beyond the file-size cap before streaming any bytes", () => {
    const headers = Array.from({ length: 16 }, (_, index) => `Column ${index + 1}`);
    const largeRow = Array.from({ length: headers.length }, () => "x".repeat(4_000));
    const rows = Array.from({ length: 90 }, () => largeRow);

    expect(() =>
      createCsvStream(csvTable(headers, rows), { maxRows: 100, maxColumns: 16 }),
    ).toThrow(ReportExportTooLargeError);
  });

  it("replays a lazy row source for preflight and streaming", async () => {
    const rows = vi.fn(() => (function* () {
      yield ["first"];
      yield ["second"];
    })());
    const result = createCsvStream(
      { headers: ["Name"], rowCount: 2, rows },
      { maxRows: 2, maxColumns: 1 },
    );

    expect(rows).toHaveBeenCalledTimes(1);
    expect(await streamText(result.body)).toContain('"second"');
    expect(rows).toHaveBeenCalledTimes(2);
  });

  it("rejects a row source that disagrees with its declared count before streaming", () => {
    expect(() =>
      createCsvStream(
        { headers: ["Name"], rowCount: 2, rows: () => [["only one"]] },
        { maxRows: 2, maxColumns: 1 },
      ),
    ).toThrow("CSV row source must match its declared row count.");
  });

  it("stops the row producer when a consumer closes the download", async () => {
    const rowCount = 10_000;
    let passes = 0;
    let streamedRows = 0;
    const result = createCsvStream(
      {
        headers: ["Name"],
        rowCount,
        rows: () => {
          const streamingPass = ++passes > 1;
          return (function* () {
            for (let index = 0; index < rowCount; index += 1) {
              if (streamingPass) streamedRows += 1;
              yield [`student-${index}`];
            }
          })();
        },
      },
      { maxRows: rowCount, maxColumns: 1 },
    );

    await new Promise<void>((resolve, reject) => {
      result.body.once("close", resolve);
      result.body.once("error", reject);
      result.body.once("data", () => result.body.destroy());
    });

    expect(streamedRows).toBeLessThan(rowCount);
  });

  it("rejects control characters that cannot safely be represented", () => {
    expect(() =>
      createCsvStream(
        csvTable(["Name"], [["student\u0000name"]]),
        { maxRows: 1, maxColumns: 1 },
      ),
    ).toThrow("unsupported control character");
  });
});
