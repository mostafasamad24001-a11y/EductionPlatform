import { Readable } from "node:stream";

export type CsvCell = string | number | boolean | null;

export interface CsvTable {
  headers: readonly string[];
  rowCount: number;
  rows: () => Iterable<readonly CsvCell[]>;
}

export interface CsvStream {
  body: Readable;
  contentLength: number;
}

const CSV_BOM = "\uFEFF";
const CSV_LINE_ENDING = "\r\n";
const MAX_CELL_BYTES = 4_096;
const MAX_EXPORT_CELLS = 100_000;
const MAX_EXPORT_BYTES = 5 * 1024 * 1024;
// These control-byte ranges are intentionally checked for CSV formula safety.
// eslint-disable-next-line no-control-regex
const FORMULA_PREFIX = /^[\s\uFEFF\u0000-\u0020]*[=+\-@]/u;
// eslint-disable-next-line no-control-regex
const UNSUPPORTED_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;

export class ReportExportTooLargeError extends Error {
  constructor() {
    super("This report is too large to export synchronously.");
    this.name = "ReportExportTooLargeError";
  }
}

function encodeCell(cell: CsvCell): string {
  if (cell === null) return "";

  if (typeof cell === "number") {
    if (!Number.isFinite(cell)) {
      throw new Error("CSV numeric values must be finite.");
    }
    // Keep numbers numeric in spreadsheet applications. In particular, do not
    // apply text-formula escaping to a genuine negative numeric value.
    return String(cell);
  }

  let text = String(cell);
  if (UNSUPPORTED_CONTROL.test(text)) {
    throw new Error("CSV text contains an unsupported control character.");
  }
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (Buffer.byteLength(text, "utf8") > MAX_CELL_BYTES) {
    throw new ReportExportTooLargeError();
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function encodeRow(row: readonly CsvCell[]): string {
  return row.map(encodeCell).join(",");
}

export function createCsvStream(
  table: CsvTable,
  limits: { maxRows: number; maxColumns: number },
): CsvStream {
  const columnCount = table.headers.length;
  const rowCount = table.rowCount;

  if (
    columnCount < 1 ||
    columnCount > limits.maxColumns ||
    !Number.isSafeInteger(rowCount) ||
    rowCount < 0 ||
    rowCount > limits.maxRows ||
    (rowCount + 1) * columnCount > MAX_EXPORT_CELLS
  ) {
    throw new ReportExportTooLargeError();
  }

  let contentLength = Buffer.byteLength(CSV_BOM, "utf8");
  const headerLine = `${encodeRow(table.headers)}${CSV_LINE_ENDING}`;
  contentLength += Buffer.byteLength(headerLine, "utf8");

  let preflightRows = 0;
  for (const row of table.rows()) {
    if (preflightRows >= rowCount) {
      throw new Error("CSV row source must match its declared row count.");
    }
    if (row.length !== columnCount) {
      throw new Error("CSV rows must match the header column count.");
    }
    preflightRows += 1;
    contentLength += Buffer.byteLength(`${encodeRow(row)}${CSV_LINE_ENDING}`, "utf8");
    if (contentLength > MAX_EXPORT_BYTES) {
      throw new ReportExportTooLargeError();
    }
  }

  if (preflightRows !== rowCount) {
    throw new Error("CSV row source must match its declared row count.");
  }

  if (contentLength > MAX_EXPORT_BYTES) {
    throw new ReportExportTooLargeError();
  }

  async function* chunks(): AsyncGenerator<Buffer> {
    yield Buffer.from(CSV_BOM, "utf8");
    yield Buffer.from(headerLine, "utf8");
    for (const row of table.rows()) {
      yield Buffer.from(`${encodeRow(row)}${CSV_LINE_ENDING}`, "utf8");
    }
  }

  return {
    body: Readable.from(chunks(), { objectMode: false, highWaterMark: 16 * 1024 }),
    contentLength,
  };
}

export const REPORT_EXPORT_CSV_LIMITS = {
  maxCellBytes: MAX_CELL_BYTES,
  maxCells: MAX_EXPORT_CELLS,
  maxBytes: MAX_EXPORT_BYTES,
} as const;
