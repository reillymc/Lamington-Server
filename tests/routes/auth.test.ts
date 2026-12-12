import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import { expect } from "expect";
import type { Express } from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { KnexDatabase } from "../../src/repositories/knex/knex.ts";
import { KnexUserRepository } from "../../src/repositories/knex/knexUserRepository.ts";
import type { components } from "../../src/routes/spec/index.ts";
import { comparePassword } from "../../src/utils/password.ts";
import { CreateUsers, PrepareAuthenticatedUser } from "../helpers/index.ts";
import {
    accessSecret,
    createTestApp,
    db,
    refreshSecret,
} from "../helpers/setup.ts";

let database: KnexDatabase;
let app: Express;

beforeEach(async () => {
    database = await db.transaction();
    app = createTestApp({ database });
});

afterEach(async () => {
    await database.rollback();
});

after(async () => {
    await db.destroy();
});

describe("Login a user", () => {
    it("should fail login with invalid email", async () => {
        const [user] = await CreateUsers(database);

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: "email@test.email",
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(401);
    });

    it("should fail login with invalid password", async () => {
        const [user] = await CreateUsers(database);

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: "invalid_password",
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(401);
    });

    it("should login with valid credentials", async () => {
        const [user] = await CreateUsers(database);

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(200);

        const data = res.body as components["schemas"]["AuthResponse"];

        expect(data.user.email).toEqual(user!.email);

        expect(data.authorization?.access).toBeTruthy();
        expect(data.authorization?.refresh).toBeTruthy();
    });

    it("should not include sensitive fields in issued tokens", async () => {
        const [user] = await CreateUsers(database);

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(200);

        const data = res.body as components["schemas"]["AuthResponse"];

        for (const token of [
            data.authorization!.access,
            data.authorization!.refresh,
        ]) {
            const payload = jwt.decode(token) as Record<string, unknown>;

            expect(payload.userId).toEqual(user!.userId);
            expect(payload.email).toEqual(user!.email);
            expect(payload.status).toEqual(user!.status);
            expect(payload).not.toHaveProperty("password");
            expect(payload).not.toHaveProperty("createdAt");
            expect(payload).not.toHaveProperty("firstName");
            expect(payload).not.toHaveProperty("lastName");
        }
    });

    it("should return pending error message when logging in with pending account", async () => {
        const [user] = await CreateUsers(database, {
            status: "P",
        });

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(200);

        const { message } = res.body as components["schemas"]["AuthResponse"];

        expect(message).toEqual("Account is pending approval");
    });

    it("should reject login for a blacklisted user", async () => {
        const [user] = await CreateUsers(database, {
            status: "B",
        });

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(401);
    });

    it("should reject login for a deleted user", async () => {
        const [user] = await CreateUsers(database, {
            status: "D",
        });

        const requestBody: components["schemas"]["AuthLogin"] = {
            email: user!.email,
            password: user!.password,
        };

        const res = await request(app).post("/v1/auth/login").send(requestBody);

        expect(res.statusCode).toEqual(401);
    });
});

describe("Register a new user", () => {
    it("should register new user with valid request and set to pending", async () => {
        const requestBody: components["schemas"]["AuthRegister"] = {
            email: "user@email.com",
            firstName: "John",
            lastName: "Doe",
            password: "secure_password",
        };

        const res = await request(app)
            .post("/v1/auth/register")
            .send(requestBody);

        expect(res.statusCode).toEqual(200);

        const { users: pendingUsers } = await KnexUserRepository.readAll(
            database,
            {
                filter: { status: "P" },
            },
        );

        expect(pendingUsers.length).toEqual(1);

        const [user] = pendingUsers;

        expect(user?.email).toEqual(requestBody.email);
        expect(user?.firstName).toEqual(requestBody.firstName);
        expect(user?.lastName).toEqual(requestBody.lastName);
        expect(user?.status).toEqual("P");
    });

    it("should convert email to lower case", async () => {
        const requestBody: components["schemas"]["AuthRegister"] = {
            email: "Email_Address@hosT.CoM",
            firstName: "John",
            lastName: "Doe",
            password: "secure_password",
        };

        const res = await request(app)
            .post("/v1/auth/register")
            .send(requestBody);

        expect(res.statusCode).toEqual(200);

        const { users: pendingUsers } = await KnexUserRepository.readAll(
            database,
            {
                filter: { status: "P" },
            },
        );

        expect(pendingUsers.length).toEqual(1);

        const [user] = pendingUsers;

        expect(user?.email).toEqual(requestBody.email?.toLowerCase());
    });

    it("hashed password should not equal plain text password", async () => {
        const requestBody = {
            email: "user@email.com",
            firstName: "John",
            lastName: "Doe",
            password: "secure_password",
        } satisfies components["schemas"]["AuthRegister"];

        const res = await request(app)
            .post("/v1/auth/register")
            .send(requestBody);

        expect(res.statusCode).toEqual(200);

        const {
            users: [user],
        } = await KnexUserRepository.readCredentials(database, {
            users: [{ email: requestBody.email }],
        });

        expect(user!.password).not.toEqual("password");

        const passwordCorrect = await comparePassword(
            requestBody.password,
            user!.password,
        );

        expect(passwordCorrect).toBeTruthy();
    });

    it("should fail to register with existing email", async () => {
        const user = {
            email: "duplicate@example.com",
            firstName: "John",
            lastName: "Doe",
            password: "secure_password",
        } satisfies components["schemas"]["AuthRegister"];

        await request(app).post("/v1/auth/register").send(user).expect(200);

        const res = await request(app).post("/v1/auth/register").send(user);

        expect(res.statusCode).toEqual(400);
    });
});

describe("Refresh authentication token", () => {
    const createValidRefreshToken = (userId: string) => {
        return jwt.sign({ userId, tokenUse: "refresh" }, refreshSecret, {
            noTimestamp: true,
            expiresIn: "5m",
        });
    };

    it("should refresh tokens with a valid refresh token", async () => {
        const [user] = await CreateUsers(database);

        const refreshToken = createValidRefreshToken(user!.userId);

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(200);
        const data = res.body;

        expect(data.authorization).toBeDefined();
        expect(data.authorization.access).toBeDefined();
        expect(data.authorization.refresh).toBeDefined();
        expect(data.user.userId).toEqual(user!.userId);
    });

    it("should fail with invalid refresh token", async () => {
        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken: "invalid-token" });

        expect(res.statusCode).toEqual(401);
    });

    it("should fail with expired refresh token", async () => {
        const expiredToken = jwt.sign(
            { userId: "some-id", tokenUse: "refresh" },
            refreshSecret,
            { noTimestamp: true, expiresIn: "-1s" },
        );

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken: expiredToken });

        expect(res.statusCode).toEqual(401);
    });

    it("should fail if user does not exist", async () => {
        const nonExistentId = "00000000-0000-0000-0000-000000000000";
        const refreshToken = createValidRefreshToken(nonExistentId);

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(401);
    });

    it("should fail if user is Blacklisted", async () => {
        const [user] = await CreateUsers(database, {
            status: "B",
        });

        const refreshToken = createValidRefreshToken(user!.userId);

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(401);
    });

    it("should fail if user is Pending", async () => {
        const [user] = await CreateUsers(database, {
            status: "P",
        });

        const refreshToken = createValidRefreshToken(user!.userId);

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(401);
    });

    it("should fail if user is Deleted", async () => {
        const [user] = await CreateUsers(database, {
            status: "D",
        });

        const refreshToken = createValidRefreshToken(user!.userId);

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(401);
    });
});

describe("Change current user password", () => {
    const loginWith = (email: string, password: string) =>
        request(app).post("/v1/auth/login").send({ email, password });

    const changePassword = (
        token: string,
        currentPassword: string,
        newPassword: string,
    ) =>
        request(app)
            .put("/v1/auth/password")
            .set("Authorization", `Bearer ${token}`)
            .send({ currentPassword, newPassword });

    it("should change the password and require the new password for login", async () => {
        const [user] = await CreateUsers(database);
        const login = await loginWith(user!.email, user!.password);

        expect(login.statusCode).toEqual(200);

        const { authorization } =
            login.body as components["schemas"]["AuthResponse"];
        const newPassword = "new secure password 123";

        const res = await changePassword(
            authorization!.access,
            user!.password,
            newPassword,
        );

        expect(res.statusCode).toEqual(204);
        expect(res.text).toEqual("");

        const oldLogin = await loginWith(user!.email, user!.password);
        expect(oldLogin.statusCode).toEqual(401);

        const newLogin = await loginWith(user!.email, newPassword);
        expect(newLogin.statusCode).toEqual(200);

        const {
            users: [storedUser],
        } = await KnexUserRepository.readCredentials(database, {
            users: [{ userId: user!.userId }],
        });

        expect(
            await comparePassword(user!.password, storedUser!.password),
        ).toBe(false);
        expect(await comparePassword(newPassword, storedUser!.password)).toBe(
            true,
        );
    });

    it("should reject an incorrect current password", async () => {
        const [token, user] = await PrepareAuthenticatedUser(database);

        const res = await changePassword(
            token.Authorization.substring(7),
            "wrong current password",
            "new secure password 123",
        );

        expect(res.statusCode).toEqual(400);
        expect(res.body).toMatchObject({ code: "INVALID_OPERATION" });

        const login = await loginWith(user.email, user.password);
        expect(login.statusCode).toEqual(200);
    });

    it("should reject reusing the current password", async () => {
        const [token, user] = await PrepareAuthenticatedUser(database);

        const res = await changePassword(
            token.Authorization.substring(7),
            user.password,
            user.password,
        );

        expect(res.statusCode).toEqual(400);
        expect(res.body).toMatchObject({ code: "INVALID_OPERATION" });
    });

    it("should reject new passwords outside the schema length limits", async () => {
        const [token] = await PrepareAuthenticatedUser(database);

        const shortRes = await changePassword(
            token.Authorization.substring(7),
            "current password",
            "short",
        );
        expect(shortRes.statusCode).toEqual(400);
        expect(shortRes.body).toMatchObject({ code: "VALIDATION_FAILED" });

        const longRes = await changePassword(
            token.Authorization.substring(7),
            "current password",
            "a".repeat(73),
        );
        expect(longRes.statusCode).toEqual(400);
        expect(longRes.body).toMatchObject({ code: "VALIDATION_FAILED" });
    });

    it("should reject long new passwords containing multi-byte characters", async () => {
        const [token, user] = await PrepareAuthenticatedUser(database);
        const newPassword = "é".repeat(40);

        const res = await changePassword(
            token.Authorization.substring(7),
            user.password,
            newPassword,
        );

        expect(res.statusCode).toEqual(400);
        expect(res.body).toMatchObject({
            code: "INVALID_OPERATION",
            message: expect.stringContaining(
                "New password must be between 12 and 72 characters",
            ),
        });
        expect(res.body.message).not.toContain("UTF-8");
        expect(res.body.message).not.toContain("bytes");
    });

    it("should reject a token whose user no longer exists", async () => {
        const token = jwt.sign(
            { userId: randomUUID(), status: "M", tokenUse: "access" },
            accessSecret,
            { noTimestamp: true, expiresIn: "1h" },
        );

        const res = await changePassword(
            token,
            "current password",
            "new secure password 123",
        );

        expect(res.statusCode).toEqual(401);
    });

    it("should reject users who became pending, blocked or deleted after token issue", async () => {
        for (const status of ["P", "B", "D"] as const) {
            const [token, user] = await PrepareAuthenticatedUser(database);

            await database("user")
                .where({ userId: user.userId })
                .update({ status });

            const res = await changePassword(
                token.Authorization.substring(7),
                user.password,
                "new secure password 123",
            );

            expect(res.statusCode).toEqual(401);
        }
    });

    it("should revoke existing refresh tokens when the password changes", async () => {
        const [user] = await CreateUsers(database);
        const login = await loginWith(user!.email, user!.password);
        const { authorization } =
            login.body as components["schemas"]["AuthResponse"];
        const newPassword = "new secure password 123";

        const res = await changePassword(
            authorization!.access,
            user!.password,
            newPassword,
        );

        expect(res.statusCode).toEqual(204);

        const [storedUser] = await database("user")
            .select("tokenVersion")
            .where({ userId: user!.userId });
        expect(storedUser.tokenVersion).toEqual(1);

        const oldRefresh = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken: authorization!.refresh });
        expect(oldRefresh.statusCode).toEqual(401);

        const newLogin = await loginWith(user!.email, newPassword);
        const newAuthorization = (
            newLogin.body as components["schemas"]["AuthResponse"]
        ).authorization;

        const newRefresh = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken: newAuthorization!.refresh });
        expect(newRefresh.statusCode).toEqual(200);
    });

    it("should reject refresh tokens without a version claim for a versioned user", async () => {
        const [user] = await CreateUsers(database);

        await database("user")
            .where({ userId: user!.userId })
            .update({ tokenVersion: 1 });

        const refreshToken = jwt.sign(
            { userId: user!.userId, tokenUse: "refresh" },
            refreshSecret,
            { noTimestamp: true, expiresIn: "1h" },
        );

        const res = await request(app)
            .post("/v1/auth/refresh")
            .send({ refreshToken });

        expect(res.statusCode).toEqual(401);
    });

    it("should reject a password change using an access token issued before the last password change", async () => {
        const [token, user] = await PrepareAuthenticatedUser(database);

        await database("user")
            .where({ userId: user.userId })
            .update({ tokenVersion: 1 });

        const res = await changePassword(
            token.Authorization.substring(7),
            user.password,
            "new secure password 123",
        );

        expect(res.statusCode).toEqual(401);
        expect(res.body).toMatchObject({ code: "UNAUTHORIZED" });

        const login = await loginWith(user.email, user.password);
        expect(login.statusCode).toEqual(200);
    });
});
