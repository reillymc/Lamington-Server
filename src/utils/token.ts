import jwt, { type JwtPayload } from "jsonwebtoken";

import type { components } from "../routes/spec/index.ts";
import { UnauthorizedError } from "./errors.ts";

type UserStatus = components["schemas"]["UserStatus"];

interface AuthData {
    userId: string;
    status: UserStatus;
    tokenUse: "access";
    tokenVersion?: number;
}

interface RefreshData {
    userId: string;
    tokenUse: "refresh";
    tokenVersion?: number;
}

const isAccessToken = (
    decoded: string | undefined | JwtPayload,
): decoded is AuthData => {
    if (decoded === undefined || typeof decoded === "string") return false;

    if (
        "userId" in decoded &&
        "status" in decoded &&
        "tokenUse" in decoded &&
        decoded.tokenUse === "access"
    )
        return true;

    return false;
};

const isRefreshToken = (
    decoded: string | undefined | JwtPayload,
): decoded is RefreshData => {
    if (decoded === undefined || typeof decoded === "string") return false;

    if (
        "userId" in decoded &&
        "tokenUse" in decoded &&
        decoded.tokenUse === "refresh"
    )
        return true;

    return false;
};

const toTokenPayload = (
    user: components["schemas"]["AuthResponse"]["user"],
    tokenUse: "access" | "refresh",
    tokenVersion: number,
) => ({
    userId: user.userId,
    email: user.email,
    status: user.status,
    tokenUse,
    tokenVersion,
});

export const createAccessToken = (
    jwtAccessSecret: string,
    expiresIn: number,
    user: components["schemas"]["AuthResponse"]["user"],
    tokenVersion = 0,
) =>
    jwt.sign(toTokenPayload(user, "access", tokenVersion), jwtAccessSecret, {
        noTimestamp: true,
        expiresIn,
    });

export const createRefreshToken = (
    jwtRefreshSecret: string,
    expiresIn: number,
    user: components["schemas"]["AuthResponse"]["user"],
    tokenVersion = 0,
) =>
    jwt.sign(toTokenPayload(user, "refresh", tokenVersion), jwtRefreshSecret, {
        noTimestamp: true,
        expiresIn,
    });

export const verifyAccessToken = (
    jwtAccessSecret: string,
    token: string | undefined,
): AuthData => {
    if (!token) {
        throw new UnauthorizedError("No Token Provided");
    }

    const decoded = jwt.verify(token, jwtAccessSecret);

    if (!isAccessToken(decoded)) {
        throw new UnauthorizedError("Invalid Token Structure");
    }

    return decoded;
};

export const verifyRefreshToken = (jwtRefreshSecret: string, token: string) => {
    const decoded = jwt.verify(token, jwtRefreshSecret);

    if (isRefreshToken(decoded)) {
        return decoded;
    }

    throw new UnauthorizedError("Invalid Token Structure");
};
