import type { components } from "../routes/spec/index.ts";
import { type CreateService, PermissionError } from "./service.ts";

const DEFAULT_LOG_LIMIT = 100;
const MAX_LOG_LIMIT = 500;

const normalizeLimit = (limit?: number): number => {
    const resolvedLimit =
        limit === undefined || !Number.isFinite(limit)
            ? DEFAULT_LOG_LIMIT
            : Math.trunc(limit);

    return Math.min(Math.max(resolvedLimit, 1), MAX_LOG_LIMIT);
};

export interface LogService {
    getAccessLogs(
        userId: string,
        limit?: number,
    ): Promise<ReadonlyArray<components["schemas"]["AccessLogEntry"]>>;
    getErrorLogs(
        userId: string,
        limit?: number,
    ): Promise<ReadonlyArray<components["schemas"]["ErrorLogEntry"]>>;
}

export const createLogService: CreateService<
    LogService,
    "logRepository" | "userRepository"
> = (database, { logRepository, userRepository }) => {
    const verifyAdmin = async (userId: string): Promise<void> => {
        const { hasPermissions } = await userRepository.verifyPermissions(
            database,
            {
                userId,
                status: ["A", "O"],
            },
        );

        if (!hasPermissions) {
            throw new PermissionError("logs");
        }
    };

    return {
        getAccessLogs: async (userId, limit) => {
            await verifyAdmin(userId);

            const { entries } = await logRepository.readAccessLogs(undefined, {
                limit: normalizeLimit(limit),
            });

            return entries;
        },
        getErrorLogs: async (userId, limit) => {
            await verifyAdmin(userId);

            const { entries } = await logRepository.readErrorLogs(undefined, {
                limit: normalizeLimit(limit),
            });

            return entries;
        },
    };
};
