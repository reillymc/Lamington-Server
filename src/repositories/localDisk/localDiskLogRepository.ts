import { open, readdir } from "node:fs/promises";
import path from "node:path";
import type { DatabaseErrorDetails } from "../../utils/databaseErrors.ts";
import type { FieldError } from "../../utils/fieldErrorTypes.ts";
import type {
    AccessLogRecord,
    ErrorLogRecord,
    LogRepository,
    LogType,
} from "../logRepository.ts";

const DEFAULT_MAX_TAIL_BYTES = 1024 * 1024;
const LOG_VERSION = 2;
const MAX_FIELD_ERRORS = 20;
const DATABASE_DETAIL_KEYS = [
    "code",
    "constraint",
    "table",
    "column",
    "schema",
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: unknown): string | undefined =>
    typeof value === "string" ? value : undefined;

const asInteger = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isInteger(value) ? value : undefined;

const asNonNegativeInteger = (value: unknown): number | undefined => {
    const integer = asInteger(value);
    return integer !== undefined && integer >= 0 ? integer : undefined;
};

const parseV2LogLine = (line: string): Record<string, unknown> | undefined => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(line);
    } catch {
        return undefined;
    }

    if (
        !isRecord(parsed) ||
        parsed.logVersion !== LOG_VERSION ||
        typeof parsed.timestamp !== "string" ||
        Number.isNaN(Date.parse(parsed.timestamp))
    ) {
        return undefined;
    }

    return parsed;
};

const parseAccessLogLine = (line: string): AccessLogRecord | undefined => {
    const entry = parseV2LogLine(line);
    if (!entry) {
        return undefined;
    }

    const { requestId, method, status, durationMs } = entry;
    const logPath = entry.path;

    if (
        typeof requestId !== "string" ||
        typeof method !== "string" ||
        typeof logPath !== "string" ||
        typeof status !== "number" ||
        !Number.isInteger(status) ||
        typeof durationMs !== "number" ||
        !Number.isFinite(durationMs)
    ) {
        return undefined;
    }

    return {
        timestamp: entry.timestamp as string,
        requestId,
        method,
        path: logPath,
        status,
        durationMs,
    };
};

const parseDatabaseDetails = (
    value: unknown,
): DatabaseErrorDetails | undefined => {
    if (!isRecord(value)) {
        return undefined;
    }

    const database: DatabaseErrorDetails = {};

    for (const key of DATABASE_DETAIL_KEYS) {
        const detail = value[key];
        if (typeof detail === "string" && detail.length > 0) {
            database[key] = detail;
        }
    }

    return Object.keys(database).length > 0 ? database : undefined;
};

const parseErrorLogLine = (line: string): ErrorLogRecord | undefined => {
    const entry = parseV2LogLine(line);
    if (!entry || typeof entry.message !== "string") {
        return undefined;
    }

    return {
        timestamp: entry.timestamp as string,
        requestId: asString(entry.requestId),
        message: entry.message,
        errorType: asString(entry.errorType),
        method: asString(entry.method),
        path: asString(entry.path),
        status: asInteger(entry.status),
        code: asString(entry.code),
        contentType: asString(entry.contentType),
        contentLength: asNonNegativeInteger(entry.contentLength),
        fieldErrors: Array.isArray(entry.fieldErrors)
            ? (entry.fieldErrors.slice(0, MAX_FIELD_ERRORS) as FieldError[])
            : undefined,
        databaseErrors: parseDatabaseDetails(entry.databaseErrors),
    };
};

const findLatestLogFile = async (
    logDirectory: string,
    type: LogType,
): Promise<string | undefined> => {
    try {
        const entries = await readdir(logDirectory, { withFileTypes: true });
        const pattern = new RegExp(`^${type}-\\d{4}-\\d{2}-\\d{2}\\.log$`);
        const name = entries
            .filter((entry) => entry.isFile() && pattern.test(entry.name))
            .map((entry) => entry.name)
            .sort()
            .pop();

        return name ? path.join(logDirectory, name) : undefined;
    } catch {
        return undefined;
    }
};

const readTailLines = async (
    filePath: string,
    maxTailBytes: number,
): Promise<ReadonlyArray<string>> => {
    const handle = await open(filePath, "r");

    try {
        const { size } = await handle.stat();
        const length = Math.min(size, Math.max(0, maxTailBytes));

        if (length === 0) {
            return [];
        }

        const buffer = Buffer.alloc(length);
        await handle.read(buffer, 0, length, size - length);

        const lines = buffer.toString("utf8").split("\n");
        if (length < size) {
            lines.shift();
        }

        return lines
            .map((line) => line.replace(/\r$/, ""))
            .filter((line) => line.trim().length > 0);
    } finally {
        await handle.close();
    }
};

const readLatestEntries = async <TRecord>(
    logDirectory: string,
    type: LogType,
    limit: number,
    maxTailBytes: number,
    parseLine: (line: string) => TRecord | undefined,
): Promise<ReadonlyArray<TRecord>> => {
    const resolvedLimit = Math.max(0, Math.trunc(limit));
    if (resolvedLimit === 0) {
        return [];
    }

    const filePath = await findLatestLogFile(logDirectory, type);
    if (!filePath) {
        return [];
    }

    let lines: ReadonlyArray<string>;
    try {
        lines = await readTailLines(filePath, maxTailBytes);
    } catch {
        return [];
    }

    const entries: TRecord[] = [];
    for (const line of lines) {
        const entry = parseLine(line);
        if (entry) {
            entries.push(entry);
        }
    }

    return entries.slice(-resolvedLimit);
};

export const createLocalDiskLogRepository = (
    logDirectory: string,
    maxTailBytes = DEFAULT_MAX_TAIL_BYTES,
): LogRepository => ({
    readAccessLogs: async (_database, { limit }) => ({
        entries: await readLatestEntries(
            logDirectory,
            "access",
            limit,
            maxTailBytes,
            parseAccessLogLine,
        ),
    }),
    readErrorLogs: async (_database, { limit }) => ({
        entries: await readLatestEntries(
            logDirectory,
            "error",
            limit,
            maxTailBytes,
            parseErrorLogLine,
        ),
    }),
});
