import { describe, it } from "node:test";
import { expect } from "expect";
import express from "express";
import request from "supertest";
import type { Logger } from "winston";
import { createErrorHandlerMiddleware } from "../../src/middleware/errorHandler.ts";
import { createRequestIdMiddleware } from "../../src/middleware/requestId.ts";
import {
    DatabaseError,
    ForeignKeyViolationError,
} from "../../src/utils/databaseErrors.ts";
import { AppError } from "../../src/utils/errors.ts";
import { ValidationError } from "../../src/utils/fieldErrors.ts";
import { silentLogger } from "../helpers/setup.ts";

type LogEntry = {
    level: string;
    message: string;
    [key: string]: unknown;
};

const createCaptureLogger = () => {
    const entries: LogEntry[] = [];
    const logger = {
        log: (entry: LogEntry) => {
            entries.push(entry);
            return logger;
        },
    } as unknown as Logger;

    return { logger, entries };
};

const buildApp = (error: unknown, logger: Logger = silentLogger) => {
    const app = express();
    app.use(createRequestIdMiddleware()[0]!);
    app.use((_request, _response, next) => next(error));
    app.use(createErrorHandlerMiddleware({ logger })[0]!);
    return app;
};

describe("Error handler middleware", () => {
    it("should surface field errors for a validation failure", async () => {
        const error = new ValidationError({
            status: 400,
            message: "request/body must have required property 'name'",
            errors: [
                {
                    path: "/body/name",
                    errorCode: "required.openapi.validation",
                    message: "must have required property 'name'",
                },
            ],
        });

        const res = await request(buildApp(error)).get("/");

        expect(res.statusCode).toEqual(400);
        expect(res.body).toMatchObject({
            error: true,
            code: "VALIDATION_FAILED",
            message: "Some fields are not valid",
        });
        expect(res.body.fieldErrors).toEqual([
            {
                path: ["name"],
                location: "body",
                code: "required",
                message: "must have required property 'name'",
            },
        ]);
    });

    it("should keep the original message when no field errors can be derived", async () => {
        const error = new ValidationError({
            status: 400,
            message: "request/body must match schema",
            errors: [
                {
                    path: "/body",
                    errorCode: "if.openapi.validation",
                    message: 'must match "then" schema',
                },
            ],
        });

        const res = await request(buildApp(error)).get("/");

        expect(res.statusCode).toEqual(400);
        expect(res.body).toMatchObject({
            error: true,
            code: "VALIDATION_FAILED",
            message: "request/body must match schema",
        });
        expect(res.body.fieldErrors).toBeUndefined();
    });

    it("should log validation diagnostics without request payload values", async () => {
        const { logger, entries } = createCaptureLogger();
        const error = new ValidationError({
            status: 400,
            message: "request/body/email must match format 'email'",
            errors: [
                {
                    path: "/body/email",
                    errorCode: "format.openapi.validation",
                    message: 'must match format "email"',
                },
            ],
        });

        const res = await request(buildApp(error, logger))
            .post("/v1/recipes?search=secret")
            .send({ email: "jane@example.com" });

        expect(res.statusCode).toEqual(400);
        expect(entries).toHaveLength(1);

        const entry = entries[0]!;
        expect(entry).toMatchObject({
            level: "error",
            message: "Some fields are not valid",
            method: "POST",
            path: "/v1/recipes",
            status: 400,
            errorType: "ValidationError",
            contentType: "application/json",
            contentLength: expect.any(Number),
            fieldErrors: [
                {
                    path: ["email"],
                    location: "body",
                    code: "format",
                    message: 'must match format "email"',
                },
            ],
        });
        expect(entry.requestId).toEqual(expect.any(String));
        expect(entry).not.toHaveProperty("request");
        expect(entry).not.toHaveProperty("body");
        expect(entry).not.toHaveProperty("query");
        expect(JSON.stringify(entry)).not.toContain("jane@example.com");
        expect(JSON.stringify(entry)).not.toContain("secret");
    });

    it("should log safe database diagnostics for integrity failures", async () => {
        const { logger, entries } = createCaptureLogger();
        const error = new ForeignKeyViolationError({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
            column: "ingredientId",
        });

        const res = await request(buildApp(error, logger))
            .post("/v1/recipes")
            .send({ ingredientId: "missing" });

        expect(res.statusCode).toEqual(500);
        expect(entries).toHaveLength(1);

        const entry = entries[0]!;
        expect(entry).toMatchObject({
            level: "error",
            message: "Internal Server Error",
            status: 500,
            errorType: "ForeignKeyViolationError",
            databaseErrors: {
                code: "23503",
                constraint: "recipe_ingredient_ingredientId_foreign",
                table: "recipe_ingredient",
                column: "ingredientId",
            },
        });
        expect(entry).not.toHaveProperty("request");
        expect(JSON.stringify(entry)).not.toContain("jane@example.com");
        expect(JSON.stringify(entry)).not.toContain("detail");
    });

    it("should log database diagnostics from an inner error", async () => {
        const { logger, entries } = createCaptureLogger();
        const error = new AppError({
            message: "Wrapped failure",
            innerError: new DatabaseError("Database failed", {
                code: "23505",
                constraint: "user_email_unique",
                table: "user",
            }),
        });

        await request(buildApp(error, logger)).get("/");

        expect(entries[0]).toMatchObject({
            level: "error",
            errorType: "AppError",
            status: 500,
            databaseErrors: {
                code: "23505",
                constraint: "user_email_unique",
                table: "user",
            },
        });
    });

    it("should redact sensitive text from server-side stacks", async () => {
        const { logger, entries } = createCaptureLogger();
        const error = new Error("failed for jane@example.com");

        await request(buildApp(error, logger)).get("/");

        const entry = entries[0]!;
        expect(entry.stackTrace).toMatchObject({
            message: "failed for [redacted-email]",
        });
        expect(JSON.stringify(entry)).not.toContain("jane@example.com");
    });
});
