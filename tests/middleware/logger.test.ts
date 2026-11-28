import { describe, it } from "node:test";
import { expect } from "expect";
import express from "express";
import request from "supertest";
import type { Logger } from "winston";
import { createLoggerMiddleware } from "../../src/middleware/logger.ts";
import { createRequestIdMiddleware } from "../../src/middleware/requestId.ts";

describe("Logger middleware", () => {
    it("should log structured access metadata without query or identifying headers", async () => {
        const entries: Array<{ message: string; meta: unknown }> = [];
        const logger = {
            http: (message: string, meta: unknown) => {
                entries.push({ message, meta });
                return logger;
            },
        } as unknown as Logger;

        const app = express();
        app.use(createRequestIdMiddleware()[0]!);
        app.use(createLoggerMiddleware({ logger })[0]!);
        app.get("/v1/recipes", (_request, response) => {
            response.status(200).json({ ok: true });
        });

        await request(app)
            .get("/v1/recipes?search=secret")
            .set("X-Request-Id", "request-123")
            .set("User-Agent", "secret-agent");

        await new Promise((resolve) => setImmediate(resolve));

        expect(entries).toHaveLength(1);
        expect(entries[0]?.message).toEqual(
            expect.stringContaining("GET /v1/recipes 200"),
        );
        expect(entries[0]?.meta).toMatchObject({
            requestId: "request-123",
            method: "GET",
            path: "/v1/recipes",
            status: 200,
            durationMs: expect.any(Number),
        });
        expect(entries[0]?.meta).not.toHaveProperty("ip");
        expect(entries[0]?.meta).not.toHaveProperty("userAgent");
        expect(JSON.stringify(entries[0]?.meta)).not.toContain("secret");
    });
});
