import type { Logger } from "winston";
import { truncateLogPath } from "../utils/logSanitization.ts";
import type { CreateMiddleware } from "./middleware.ts";

type CreateLoggerMiddlewareConfig = {
    logger: Logger;
};

const toDurationMs = (startedAt: bigint): number =>
    Number(process.hrtime.bigint() - startedAt) / 1_000_000;

export const createLoggerMiddleware: CreateMiddleware<
    CreateLoggerMiddlewareConfig
> = ({ logger }) => [
    (request, response, next) => {
        const startedAt = process.hrtime.bigint();

        response.once("finish", () => {
            const durationMs = toDurationMs(startedAt);
            const path = truncateLogPath(request.path);

            logger.http(
                `${request.method} ${path} ${response.statusCode} ${durationMs.toFixed(1)}ms`,
                {
                    requestId: request.requestId,
                    method: request.method,
                    path,
                    status: response.statusCode,
                    durationMs: Math.round(durationMs * 1000) / 1000,
                },
            );
        });

        next();
    },
];
