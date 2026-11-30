import { after, afterEach, beforeEach, describe, it } from "node:test";
import { expect } from "expect";
import type { Express } from "express";
import request from "supertest";
import type { KnexDatabase } from "../../src/repositories/knex/knex.ts";
import type { LogRepository } from "../../src/repositories/logRepository.ts";
import type { components } from "../../src/routes/spec/index.ts";
import { PrepareAuthenticatedUser } from "../helpers/index.ts";
import { createTestApp, db } from "../helpers/setup.ts";

after(async () => {
    await db.destroy();
});

const timestamp = new Date("2026-11-28T16:13:19.000Z");

const createLogRepository = (
    overrides: Partial<LogRepository> = {},
): LogRepository => ({
    readAccessLogs: async () => ({ entries: [] }),
    readErrorLogs: async () => ({ entries: [] }),
    ...overrides,
});

describe("Get latest access logs", () => {
    let database: KnexDatabase;

    beforeEach(async () => {
        database = await db.transaction();
    });

    afterEach(async () => {
        await database.rollback();
    });

    const setupApp = (logRepository: LogRepository): Express =>
        createTestApp({ database, repositories: { logRepository } });

    it("should fail for non-administrators", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "M");
        const app = setupApp(createLogRepository());

        const res = await request(app).get("/v1/logs/access").set(token);

        expect(res.statusCode).toEqual(403);
    });

    it("should return access logs for administrators", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "A");
        const app = setupApp(
            createLogRepository({
                readAccessLogs: async () => ({
                    entries: [
                        {
                            timestamp: timestamp.toISOString(),
                            requestId: "request-access",
                            method: "GET",
                            path: "/v1/recipes",
                            status: 200,
                            durationMs: 12.5,
                        },
                    ],
                }),
            }),
        );

        const res = await request(app).get("/v1/logs/access").set(token);

        expect(res.statusCode).toEqual(200);
        expect(res.headers["cache-control"]).toEqual("no-store");

        const logs = res.body as components["schemas"]["AccessLogEntry"][];
        expect(logs).toEqual([
            {
                timestamp: timestamp.toISOString(),
                requestId: "request-access",
                method: "GET",
                path: "/v1/recipes",
                status: 200,
                durationMs: 12.5,
            },
        ]);
    });

    it("should allow owners to read access logs", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "O");
        const app = setupApp(createLogRepository());

        const res = await request(app).get("/v1/logs/access").set(token);

        expect(res.statusCode).toEqual(200);
    });

    it("should request the default and provided limits", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "A");
        const limits: number[] = [];
        const app = setupApp(
            createLogRepository({
                readAccessLogs: async (_database, { limit }) => {
                    limits.push(limit);
                    return { entries: [] };
                },
            }),
        );

        await request(app).get("/v1/logs/access").set(token);
        await request(app).get("/v1/logs/access?limit=7").set(token);

        expect(limits).toEqual([100, 7]);
    });

    it("should reject limits outside the supported range", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "A");
        const app = setupApp(createLogRepository());

        const tooSmall = await request(app)
            .get("/v1/logs/access?limit=0")
            .set(token);
        const tooLarge = await request(app)
            .get("/v1/logs/access?limit=501")
            .set(token);

        expect(tooSmall.statusCode).toEqual(400);
        expect(tooLarge.statusCode).toEqual(400);
    });
});

describe("Get latest error logs", () => {
    let database: KnexDatabase;

    beforeEach(async () => {
        database = await db.transaction();
    });

    afterEach(async () => {
        await database.rollback();
    });

    const setupApp = (logRepository: LogRepository): Express =>
        createTestApp({ database, repositories: { logRepository } });

    it("should fail for non-administrators", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "M");
        const app = setupApp(createLogRepository());

        const res = await request(app).get("/v1/logs/error").set(token);

        expect(res.statusCode).toEqual(403);
    });

    it("should return safe error logs without request payload fields", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "A");
        const app = setupApp(
            createLogRepository({
                readErrorLogs: async () => ({
                    entries: [
                        {
                            timestamp: timestamp.toISOString(),
                            requestId: "request-error",
                            message: "Failed to build recipe",
                            errorType: "ForeignKeyViolationError",
                            contentType: "application/json",
                            contentLength: 123,
                            method: "POST",
                            path: "/v1/recipes",
                            status: 500,
                            code: "INTERNAL_ERROR",
                            fieldErrors: [
                                {
                                    path: ["ingredients", "0", "ingredientId"],
                                    location: "body",
                                    code: "unknownReference",
                                    message: "Ingredient not found",
                                },
                            ],
                            databaseErrors: {
                                code: "23503",
                                constraint:
                                    "recipe_ingredient_ingredientId_foreign",
                                table: "recipe_ingredient",
                                column: "ingredientId",
                            },
                        },
                    ],
                }),
            }),
        );

        const res = await request(app).get("/v1/logs/error").set(token);

        expect(res.statusCode).toEqual(200);
        expect(res.headers["cache-control"]).toEqual("no-store");

        const logs = res.body as components["schemas"]["ErrorLogEntry"][];
        expect(logs).toEqual([
            {
                timestamp: timestamp.toISOString(),
                requestId: "request-error",
                message: "Failed to build recipe",
                errorType: "ForeignKeyViolationError",
                contentType: "application/json",
                contentLength: 123,
                method: "POST",
                path: "/v1/recipes",
                status: 500,
                code: "INTERNAL_ERROR",
                fieldErrors: [
                    {
                        path: ["ingredients", "0", "ingredientId"],
                        location: "body",
                        code: "unknownReference",
                        message: "Ingredient not found",
                    },
                ],
                databaseErrors: {
                    code: "23503",
                    constraint: "recipe_ingredient_ingredientId_foreign",
                    table: "recipe_ingredient",
                    column: "ingredientId",
                },
            },
        ]);
        expect(logs[0]).not.toHaveProperty("stack");
        expect(logs[0]).not.toHaveProperty("body");
        expect(logs[0]).not.toHaveProperty("query");
    });

    it("should support error entries without request metadata", async () => {
        const [token] = await PrepareAuthenticatedUser(database, "A");
        const app = setupApp(
            createLogRepository({
                readErrorLogs: async () => ({
                    entries: [
                        {
                            timestamp: timestamp.toISOString(),
                            requestId: "request-job",
                            message: "Scheduled job failed",
                        },
                    ],
                }),
            }),
        );

        const res = await request(app).get("/v1/logs/error").set(token);

        expect(res.statusCode).toEqual(200);
        expect(res.body).toEqual([
            {
                timestamp: timestamp.toISOString(),
                requestId: "request-job",
                message: "Scheduled job failed",
            },
        ]);
    });
});
