import type { DatabaseErrorDetails } from "../utils/databaseErrors.ts";
import type { FieldError } from "../utils/fieldErrorTypes.ts";
import type { RepositoryService } from "./repository.ts";

export type LogType = "access" | "error";

export type AccessLogRecord = {
    timestamp: string;
    requestId: string;
    method: string;
    path: string;
    status: number;
    durationMs: number;
};

export type ErrorLogRecord = {
    timestamp: string;
    requestId?: string;
    message: string;
    errorType?: string;
    method?: string;
    path?: string;
    status?: number;
    code?: string;
    contentType?: string;
    contentLength?: number;
    fieldErrors?: ReadonlyArray<FieldError>;
    databaseErrors?: DatabaseErrorDetails;
};

export interface LogRepository {
    readAccessLogs: RepositoryService<
        undefined,
        { limit: number },
        { entries: ReadonlyArray<AccessLogRecord> }
    >;
    readErrorLogs: RepositoryService<
        undefined,
        { limit: number },
        { entries: ReadonlyArray<ErrorLogRecord> }
    >;
}
