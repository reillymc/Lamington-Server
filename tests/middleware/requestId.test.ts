import { describe, it } from "node:test";
import { expect } from "expect";
import express from "express";
import request from "supertest";
import { createRequestIdMiddleware } from "../../src/middleware/requestId.ts";

const buildApp = () => {
    const app = express();
    app.use(createRequestIdMiddleware()[0]!);
    app.get("/", (req, res) => {
        res.status(200).json({ requestId: req.requestId });
    });
    return app;
};

describe("Request ID middleware", () => {
    it("should reuse a valid inbound request ID", async () => {
        const res = await request(buildApp())
            .get("/")
            .set("X-Request-Id", "request-123");

        expect(res.statusCode).toEqual(200);
        expect(res.headers["x-request-id"]).toEqual("request-123");
        expect(res.body).toEqual({ requestId: "request-123" });
    });

    it("should generate a request ID when none is provided", async () => {
        const res = await request(buildApp()).get("/");

        expect(res.statusCode).toEqual(200);
        expect(res.headers["x-request-id"]).toEqual(expect.any(String));
        expect(res.body.requestId).toEqual(res.headers["x-request-id"]);
    });

    it("should ignore an invalid inbound request ID", async () => {
        const res = await request(buildApp())
            .get("/")
            .set("X-Request-Id", "invalid request id");

        expect(res.statusCode).toEqual(200);
        expect(res.headers["x-request-id"]).not.toEqual("invalid request id");
        expect(res.body.requestId).toEqual(res.headers["x-request-id"]);
    });
});
