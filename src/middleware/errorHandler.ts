import type { ErrorRequestHandler } from "express";
import type { Logger } from "winston";
import { DatabaseError } from "../utils/databaseErrors.ts";
import { AppError } from "../utils/errors.ts";
import { ValidationError } from "../utils/fieldErrors.ts";
import type { FieldError } from "../utils/fieldErrorTypes.ts";
import {
    redactSensitiveText,
    sanitizeLogMessage,
    truncateLogPath,
} from "../utils/logSanitization.ts";
import type { CreateMiddleware, Middleware } from "./middleware.ts";

type CreateErrorHandlerMiddlewareConfig = {
    logger: Logger;
};

const sanitizeFieldErrors = (
    fieldErrors: FieldError[] | undefined,
): FieldError[] | undefined => {
    if (!fieldErrors?.length) {
        return undefined;
    }

    return fieldErrors.slice(0, 20).map((fieldError) => ({
        path: fieldError.path.map((segment) =>
            sanitizeLogMessage(segment, 100),
        ),
        ...(fieldError.location ? { location: fieldError.location } : {}),
        code: sanitizeLogMessage(fieldError.code, 100),
        message: sanitizeLogMessage(fieldError.message, 500),
    }));
};

const buildStackTrace = (error: unknown) => {
    if (!(error instanceof Error)) {
        return undefined;
    }

    const message = error.message
        ? redactSensitiveText(error.message, 1000)
        : undefined;
    const stack = error.stack ? redactSensitiveText(error.stack) : undefined;

    if (!message && !stack) {
        return undefined;
    }

    return { message, stack };
};

export const createErrorHandlerMiddleware: CreateMiddleware<
    CreateErrorHandlerMiddlewareConfig
> = ({ logger }) => {
    const errorHandler: ErrorRequestHandler = (
        error: unknown,
        request,
        response,
        _next,
    ) => {
        let status = 500;
        let code: string | undefined;
        let message = "Internal Server Error";
        let innerError: unknown;
        let fieldErrors: FieldError[] | undefined;

        if (error instanceof AppError) {
            status = error.status;
            code = error.code;
            message = error.message;
            innerError = error.innerError;
            fieldErrors = error.fieldErrors;
        } else if (error instanceof Error) {
            innerError = error;

            if (!(error instanceof AppError)) {
                // Framework errors (body-parser, http-errors, express-openapi-validator
                // HttpError) carry their status on `status`/`statusCode` instead of
                // being AppErrors. Without this, oversized payloads surface as 500.
                const errorWithStatus = error as
                    | {
                          status?: unknown;
                          statusCode?: unknown;
                      }
                    | undefined;
                if (typeof errorWithStatus?.status === "number") {
                    status = errorWithStatus.status;
                } else if (typeof errorWithStatus?.statusCode === "number") {
                    status = errorWithStatus.statusCode;
                }
            }
        }

        const hasFieldErrors = !!fieldErrors && fieldErrors.length > 0;

        if (
            error instanceof ValidationError &&
            status === 400 &&
            hasFieldErrors
        ) {
            message = "Some fields are not valid";
        }

        const contentTypeHeader = request.get("content-type");
        const contentType = contentTypeHeader
            ? sanitizeLogMessage(contentTypeHeader, 255)
            : undefined;
        const contentLengthHeader = request.get("content-length");
        const contentLength =
            contentLengthHeader && /^\d+$/.test(contentLengthHeader)
                ? Number(contentLengthHeader)
                : undefined;
        const safeFieldErrors = sanitizeFieldErrors(fieldErrors);
        const databaseErrors =
            error instanceof DatabaseError
                ? error.database
                : innerError instanceof DatabaseError
                  ? innerError.database
                  : undefined;
        const errorType =
            error instanceof Error
                ? sanitizeLogMessage(error.name, 100)
                : undefined;
        const stackTrace = buildStackTrace(innerError ?? error);

        logger.log({
            level: "error",
            message: sanitizeLogMessage(message || "Unknown Error"),
            requestId: request.requestId,
            method: request.method,
            path: truncateLogPath(request.path),
            status,
            code,
            errorType,
            contentType,
            contentLength,
            fieldErrors: safeFieldErrors,
            databaseErrors,
            stackTrace,
        });

        return response.status(status).json({
            error: true,
            code,
            message: message,
            fieldErrors: hasFieldErrors ? fieldErrors : undefined,
        });
    };

    return [errorHandler as unknown as Middleware];
};
