import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { expect } from "expect";
import { createLogger } from "winston";
import { createLocalDiskLogTransports } from "../../src/utils/logging.ts";

const withLogDirectory = async <T>(
    action: (logDirectory: string) => Promise<T> | T,
): Promise<T> => {
    const logDirectory = await mkdtemp(
        path.join(os.tmpdir(), "lamington-logging-"),
    );

    try {
        return await action(logDirectory);
    } finally {
        await rm(logDirectory, { recursive: true, force: true });
    }
};

const readJsonLines = async (filePath: string) => {
    const content = await readFile(filePath, "utf8");
    return content
        .trim()
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
};

const waitForLogFile = async (
    logDirectory: string,
    prefix: "access" | "error",
): Promise<string> => {
    for (let attempt = 0; attempt < 20; attempt++) {
        try {
            return await findLogFile(logDirectory, prefix);
        } catch {
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
    }

    return findLogFile(logDirectory, prefix);
};

const findLogFile = async (
    logDirectory: string,
    prefix: "access" | "error",
): Promise<string> => {
    const files = await readdir(logDirectory);
    const file = files.find(
        (name) => name.startsWith(`${prefix}-`) && name.endsWith(".log"),
    );

    if (!file) {
        throw new Error(`Missing ${prefix} log file`);
    }

    return path.join(logDirectory, file);
};

describe("Local disk logging transports", () => {
    it("should route error and access logs to the configured directory", () =>
        withLogDirectory((logDirectory) => {
            const transports = createLocalDiskLogTransports({
                logDirectory,
                logLevel: "http",
                isProduction: false,
            });

            expect(transports).toHaveLength(3);
            expect(transports[0]).toMatchObject({
                level: "error",
                filename: "error-%DATE%.log",
                dirname: logDirectory,
                options: {
                    maxSize: "10m",
                    maxFiles: "60d",
                    zippedArchive: true,
                },
            });
            expect(transports[1]).toMatchObject({
                level: "http",
                filename: "access-%DATE%.log",
                dirname: logDirectory,
                options: {
                    maxSize: "10m",
                    maxFiles: "60d",
                    zippedArchive: true,
                },
            });
            expect(transports[2]?.level).toEqual("http");
        }));

    it("should use the production console format when enabled", () =>
        withLogDirectory((logDirectory) => {
            const transports = createLocalDiskLogTransports({
                logDirectory,
                logLevel: "info",
                isProduction: true,
            });

            expect(transports).toHaveLength(3);
            expect(transports[2]?.level).toEqual("info");
        }));

    it("should write access and error entries as versioned JSON", () =>
        withLogDirectory(async (logDirectory) => {
            const transports = createLocalDiskLogTransports({
                logDirectory,
                logLevel: "error",
                isProduction: true,
            });
            const logger = createLogger({ transports: transports.slice(0, 2) });

            logger.http("GET /v1/test 200 5ms", {
                requestId: "request-access",
                method: "GET",
                path: "/v1/test",
                status: 200,
                durationMs: 5,
            });
            logger.error("Request failed", {
                requestId: "request-error",
                method: "POST",
                path: "/v1/test",
                status: 500,
                code: "INTERNAL_ERROR",
            });

            await new Promise<void>((resolve, reject) => {
                logger.once("finish", resolve);
                logger.once("error", reject);
                logger.end();
            });

            const accessEntries = await readJsonLines(
                await waitForLogFile(logDirectory, "access"),
            );
            const errorEntries = await readJsonLines(
                await waitForLogFile(logDirectory, "error"),
            );

            expect(accessEntries).toHaveLength(1);
            expect(accessEntries[0]).toMatchObject({
                logVersion: 2,
                level: "http",
                requestId: "request-access",
                method: "GET",
                path: "/v1/test",
                status: 200,
                durationMs: 5,
            });
            expect(accessEntries[0]?.timestamp).toEqual(expect.any(String));

            expect(errorEntries).toHaveLength(1);
            expect(errorEntries[0]).toMatchObject({
                logVersion: 2,
                level: "error",
                message: "Request failed",
                requestId: "request-error",
                method: "POST",
                path: "/v1/test",
                status: 500,
                code: "INTERNAL_ERROR",
            });
            expect(errorEntries[0]?.timestamp).toEqual(expect.any(String));
        }));
});
