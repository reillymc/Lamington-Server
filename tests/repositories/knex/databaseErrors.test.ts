import { describe, it } from "node:test";
import { expect } from "expect";
import { createKnexRepository } from "../../../src/repositories/knex/common/createKnexRepository.ts";
import {
    getDatabaseErrorDetails,
    mapDatabaseError,
} from "../../../src/repositories/knex/common/databaseErrors.ts";
import {
    DatabaseError,
    ForeignKeyViolationError,
    UniqueViolationError,
} from "../../../src/utils/databaseErrors.ts";

describe("Database error mapping", () => {
    it("should extract safe database details without detail values", () => {
        const details = getDatabaseErrorDetails({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
            column: "ingredientId",
            schema: "lamington",
            detail: "Key (email)=(jane@example.com) is not present",
        });

        expect(details).toEqual({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
            column: "ingredientId",
            schema: "lamington",
        });
        expect(JSON.stringify(details)).not.toContain("jane@example.com");
    });

    it("should ignore code-only and application errors", () => {
        expect(getDatabaseErrorDetails({ code: "23503" })).toBeUndefined();
        expect(getDatabaseErrorDetails({ code: "NOT_FOUND" })).toBeUndefined();
        expect(getDatabaseErrorDetails("not an error")).toBeUndefined();
    });

    it("should map foreign key and unique violations to domain errors", () => {
        const foreignKeyError = mapDatabaseError({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
            detail: "Key (ingredientId)=(missing) is not present",
        });
        const uniqueError = mapDatabaseError({
            code: "23505",
            constraint: "user_email_unique",
            table: "user",
        });

        expect(foreignKeyError).toBeInstanceOf(ForeignKeyViolationError);
        expect(foreignKeyError).toBeInstanceOf(DatabaseError);
        expect((foreignKeyError as ForeignKeyViolationError).database).toEqual({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
        });
        expect(uniqueError).toBeInstanceOf(UniqueViolationError);
        expect((uniqueError as UniqueViolationError).database).toEqual({
            code: "23505",
            constraint: "user_email_unique",
            table: "user",
        });
    });

    it("should map other database errors to a generic database error", () => {
        const error = mapDatabaseError({
            code: "23514",
            constraint: "recipe_rating_check",
            table: "recipe",
            detail: "Failing row contains 101",
        });

        expect(error).toBeInstanceOf(DatabaseError);
        expect(error).not.toBeInstanceOf(ForeignKeyViolationError);
        expect(error).not.toBeInstanceOf(UniqueViolationError);
        expect((error as DatabaseError).database).toEqual({
            code: "23514",
            constraint: "recipe_rating_check",
            table: "recipe",
        });
        expect(JSON.stringify(error)).not.toContain("Failing row");
    });

    it("should leave non-database and existing database errors unchanged", () => {
        const originalError = new Error("failed");
        const databaseError = new DatabaseError("database failed", {
            code: "23503",
            table: "recipe",
        });

        expect(mapDatabaseError(originalError)).toBe(originalError);
        expect(mapDatabaseError(databaseError)).toBe(databaseError);
    });
});

describe("createKnexRepository", () => {
    it("should wrap method failures while preserving successful results", async () => {
        const repository = {
            value: 42,
            read: async () => "ok",
            fail: async () => {
                throw {
                    code: "23503",
                    constraint: "recipe_ingredient_ingredientId_foreign",
                    table: "recipe_ingredient",
                };
            },
        };
        const wrapped = createKnexRepository(repository);

        expect(wrapped.value).toEqual(42);
        await expect(wrapped.read()).resolves.toEqual("ok");

        let caught: unknown;
        try {
            await wrapped.fail();
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(ForeignKeyViolationError);
        expect((caught as ForeignKeyViolationError).database).toEqual({
            code: "23503",
            constraint: "recipe_ingredient_ingredientId_foreign",
            table: "recipe_ingredient",
        });
    });

    it("should preserve non-database errors", async () => {
        const failure = new Error("failed");
        const repository = {
            fail: async () => {
                throw failure;
            },
        };
        const wrapped = createKnexRepository(repository);

        await expect(wrapped.fail()).rejects.toBe(failure);
    });
});
