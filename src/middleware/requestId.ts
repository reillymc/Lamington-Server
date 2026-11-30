import { randomUUID } from "node:crypto";
import type { CreateMiddleware } from "./middleware.ts";

const REQUEST_ID_PATTERN = /^[a-z0-9._-]{8,128}$/i;

export const createRequestIdMiddleware: CreateMiddleware = () => [
    (request, response, next) => {
        const inboundRequestId = request.header("x-request-id")?.trim();
        const requestId =
            inboundRequestId && REQUEST_ID_PATTERN.test(inboundRequestId)
                ? inboundRequestId
                : randomUUID();

        request.requestId = requestId;
        response.setHeader("X-Request-Id", requestId);

        next();
    },
];
