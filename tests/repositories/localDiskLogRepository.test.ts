import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { expect } from "expect";
import { createLocalDiskLogRepository } from "../../src/repositories/localDisk/localDiskLogRepository.ts";

let logDirectory: string;

beforeEach(async () => {
    logDirectory = await mkdtemp(path.join(os.tmpdir(), "lamington-logs-"));
});

afterEach(async () => {
    await rm(logDirectory, { recursive: true, force: true });
});

const timestamp = "2026-11-28T16:13:19.000Z";

const createAccessEntry = (
    requestPath: string,
    overrides: Record<string, unknown> = {},
) =>
    JSON.stringify({
        logVersion: 2,
        level: "http",
        message: `GET ${requestPath} 200 12.5ms`,
        timestamp,
        requestId: "request-access",
        method: "GET",
        path: requestPath,
        status: 200,
        durationMs: 12.5,
        ...overrides,
    });

const createErrorEntry = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
        logVersion: 2,
        level: "error",
        message: "Request failed",
        timestamp,
        requestId: "request-error",
        stackTrace: {
            message: "internal failure",
            stack: "at internal",
        },
        ...overrides,
    });

const writeLog = async (name: string, lines: ReadonlyArray<string>) => {
    await writeFile(path.join(logDirectory, name), `${lines.join("\n")}\n`);
};

describe("Local disk log repository", () => {
    it("should return the latest access entries from the newest file", async () => {
        await writeLog("access-2026-11-27.log", [
            createAccessEntry("/v1/older"),
        ]);
        await writeLog("access-2026-11-28.log", [
            createAccessEntry("/v1/recipes"),
            createAccessEntry("/v1/recipes/123", {
                requestId: "request-second",
                status: 404,
                durationMs: 4.2,
                timestamp: "2026-11-28T16:14:20.000Z",
            }),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 2,
        });

        expect(entries).toHaveLength(2);
        expect(entries[0]).toEqual({
            timestamp,
            requestId: "request-access",
            method: "GET",
            path: "/v1/recipes",
            status: 200,
            durationMs: 12.5,
        });
        expect(entries[1]).toEqual({
            timestamp: "2026-11-28T16:14:20.000Z",
            requestId: "request-second",
            method: "GET",
            path: "/v1/recipes/123",
            status: 404,
            durationMs: 4.2,
        });
    });

    it("should return only the requested number of latest entries", async () => {
        await writeLog("access-2026-11-28.log", [
            createAccessEntry("/v1/first"),
            createAccessEntry("/v1/second"),
            createAccessEntry("/v1/third"),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 1,
        });

        expect(entries).toHaveLength(1);
        expect(entries[0]?.path).toEqual("/v1/third");
    });

    it("should parse error entries and skip malformed lines", async () => {
        await writeLog("error-2026-11-28.log", [
            createErrorEntry({
                message: "Request failed",
                method: "POST",
                path: "/v1/recipes",
                status: 500,
                code: "INTERNAL_ERROR",
                errorType: "ForeignKeyViolationError",
                contentType: "application/json",
                contentLength: 123,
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
                    detail: "Key (email)=(jane@example.com) is not present",
                },
            }),
            JSON.stringify({
                logVersion: 2,
                level: "error",
                message: "Job failed",
                timestamp,
            }),
            "not json",
            JSON.stringify([]),
            JSON.stringify({ message: "Missing timestamp" }),
            JSON.stringify({
                logVersion: 1,
                message: "Legacy",
                timestamp,
                requestId: "request-legacy",
            }),
            JSON.stringify({
                logVersion: 2,
                message: "Invalid timestamp",
                timestamp: "not-a-timestamp",
                requestId: "request-invalid",
            }),
            JSON.stringify({
                logVersion: 2,
                message: "Invalid request fields",
                timestamp,
                requestId: "request-invalid",
                method: 1,
                path: 2,
                status: "500",
                code: 3,
                fieldErrors: "invalid",
                databaseErrors: "invalid",
            }),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readErrorLogs(undefined, {
            limit: 10,
        });

        expect(entries).toHaveLength(3);
        expect(entries[0]).toEqual({
            timestamp,
            requestId: "request-error",
            message: "Request failed",
            method: "POST",
            path: "/v1/recipes",
            status: 500,
            code: "INTERNAL_ERROR",
            errorType: "ForeignKeyViolationError",
            contentType: "application/json",
            contentLength: 123,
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
        });
        expect(entries[1]).toEqual({
            timestamp,
            message: "Job failed",
        });
        expect(entries[2]).toEqual({
            timestamp,
            requestId: "request-invalid",
            message: "Invalid request fields",
        });
    });

    it("should ignore rotated, compressed and audit files", async () => {
        await writeLog("access-2026-11-28.log.gz", [
            createAccessEntry("/v1/compressed"),
        ]);
        await writeLog("access-2026-11-28.log.1", [
            createAccessEntry("/v1/rotated"),
        ]);
        await writeLog(".audit.json", ["{}"]);
        await writeLog("other.log", [createAccessEntry("/v1/other")]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 10,
        });

        expect(entries).toEqual([]);
    });

    it("should return empty entries when the directory or log file is missing", async () => {
        const repository = createLocalDiskLogRepository(
            path.join(logDirectory, "missing"),
        );

        await expect(
            repository.readAccessLogs(undefined, { limit: 10 }),
        ).resolves.toEqual({ entries: [] });
        await expect(
            repository.readErrorLogs(undefined, { limit: 10 }),
        ).resolves.toEqual({ entries: [] });
    });

    it("should skip empty and malformed access log lines", async () => {
        await writeLog("access-2026-11-28.log", [
            "",
            "2026-11-28 16:00:00 http: ::ffff:127.0.0.1 - GET /v1/legacy HTTP/1.1 200 - - 4.2 ms",
            JSON.stringify({
                logVersion: 2,
                level: "http",
                timestamp,
                requestId: "request-missing-fields",
            }),
            createAccessEntry("/v1/recipes"),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 10,
        });

        expect(entries).toHaveLength(1);
        expect(entries[0]?.path).toEqual("/v1/recipes");
    });

    it("should only read the tail of large log files", async () => {
        const firstLine = createAccessEntry(`/v1/first?${"x".repeat(200)}`);
        const secondLine = createAccessEntry("/v1/second");
        await writeLog("access-2026-11-28.log", [firstLine, secondLine]);

        const repository = createLocalDiskLogRepository(
            logDirectory,
            Buffer.byteLength(secondLine) + 5,
        );
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 10,
        });

        expect(entries).toHaveLength(1);
        expect(entries[0]?.path).toEqual("/v1/second");
    });

    it("should return no entries when the tail limit is zero", async () => {
        await writeLog("access-2026-11-28.log", [
            createAccessEntry("/v1/recipes"),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory, 0);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 10,
        });

        expect(entries).toEqual([]);
    });

    it("should return no entries when the limit is zero", async () => {
        await writeLog("access-2026-11-28.log", [
            createAccessEntry("/v1/recipes"),
        ]);

        const repository = createLocalDiskLogRepository(logDirectory);
        const { entries } = await repository.readAccessLogs(undefined, {
            limit: 0,
        });

        expect(entries).toEqual([]);
    });
});
