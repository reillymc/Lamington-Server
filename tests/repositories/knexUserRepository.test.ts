import { after, afterEach, beforeEach, describe, it } from "node:test";
import { expect } from "expect";
import type { KnexDatabase } from "../../src/repositories/knex/knex.ts";
import { KnexUserRepository } from "../../src/repositories/knex/knexUserRepository.ts";
import { hashPassword } from "../../src/utils/password.ts";
import { CreateUsers } from "../helpers/index.ts";
import { db } from "../helpers/setup.ts";

let database: KnexDatabase;

beforeEach(async () => {
    database = await db.transaction();
});

afterEach(async () => {
    await database.rollback();
});

after(async () => {
    await db.destroy();
});

describe("UserRepository", () => {
    describe("updatePassword", () => {
        it("should only update when the expected password matches", async () => {
            const [user] = await CreateUsers(database);
            const newPasswordHash = await hashPassword(
                "new secure password 123",
            );

            const { users: stale } = await KnexUserRepository.updatePassword(
                database,
                {
                    users: [
                        {
                            userId: user!.userId,
                            password: newPasswordHash,
                            currentPassword: "stale password hash",
                        },
                    ],
                },
            );

            expect(stale).toEqual([]);

            const [unchanged] = await database("user")
                .select("password", "tokenVersion")
                .where({ userId: user!.userId });

            expect(unchanged.password).not.toEqual(newPasswordHash);
            expect(unchanged.tokenVersion).toEqual(0);

            const { users: updated } = await KnexUserRepository.updatePassword(
                database,
                {
                    users: [
                        {
                            userId: user!.userId,
                            password: newPasswordHash,
                            currentPassword: unchanged.password,
                        },
                    ],
                },
            );

            expect(updated).toEqual([{ userId: user!.userId }]);

            const [stored] = await database("user")
                .select("password", "tokenVersion")
                .where({ userId: user!.userId });

            expect(stored.password).toEqual(newPasswordHash);
            expect(stored.tokenVersion).toEqual(1);
        });
    });
});
