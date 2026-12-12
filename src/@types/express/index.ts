import type { components } from "../../routes/spec/index.ts";

type UserStatus = components["schemas"]["UserStatus"];

declare module "express" {
    interface Request {
        requestId: string;
        session: {
            userId: string;
            status: UserStatus;
            tokenVersion?: number;
        };
    }
}

declare module "express-serve-static-core" {
    interface Request {
        requestId: string;
        session: {
            userId: string;
            status: UserStatus;
            tokenVersion?: number;
        };
    }
}
