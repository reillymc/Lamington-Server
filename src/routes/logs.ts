import express from "express";
import type { CreateRouter } from "./route.ts";
import type { paths, routes } from "./spec/index.ts";

export const createLogRouter: CreateRouter<
    "logService",
    "rateLimiterControlled"
> = ({ logService }, middleware) =>
    express
        .Router()
        .get<
            routes,
            paths["/logs/access"]["get"]["parameters"]["path"],
            paths["/logs/access"]["get"]["responses"]["200"]["content"]["application/json"],
            paths["/logs/access"]["get"]["requestBody"],
            paths["/logs/access"]["get"]["parameters"]["query"]
        >(
            "/logs/access",
            ...middleware.rateLimiterControlled,
            async ({ query, session }, res) => {
                const data = await logService.getAccessLogs(
                    session.userId,
                    query?.limit,
                );
                res.set("Cache-Control", "no-store");
                return res.status(200).json(data);
            },
        )
        .get<
            routes,
            paths["/logs/error"]["get"]["parameters"]["path"],
            paths["/logs/error"]["get"]["responses"]["200"]["content"]["application/json"],
            paths["/logs/error"]["get"]["requestBody"],
            paths["/logs/error"]["get"]["parameters"]["query"]
        >(
            "/logs/error",
            ...middleware.rateLimiterControlled,
            async ({ query, session }, res) => {
                const data = await logService.getErrorLogs(
                    session.userId,
                    query?.limit,
                );
                res.set("Cache-Control", "no-store");
                return res.status(200).json(data);
            },
        );
