import {
    DatabaseError,
    type DatabaseErrorDetails,
    ForeignKeyViolationError,
    UniqueViolationError,
} from "../../../utils/databaseErrors.ts";

const PostgresErrorCodes = {
    FOREIGN_KEY_VIOLATION: "23503",
    UNIQUE_VIOLATION: "23505",
} as const;

const DATABASE_DETAIL_KEYS = [
    "code",
    "constraint",
    "table",
    "column",
    "schema",
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isForeignKeyViolation = (error: unknown): boolean =>
    isRecord(error) && error.code === PostgresErrorCodes.FOREIGN_KEY_VIOLATION;

const isUniqueViolation = (error: unknown): boolean =>
    isRecord(error) && error.code === PostgresErrorCodes.UNIQUE_VIOLATION;

export const getDatabaseErrorDetails = (
    error: unknown,
): DatabaseErrorDetails | undefined => {
    if (!isRecord(error)) {
        return undefined;
    }

    const database: DatabaseErrorDetails = {};

    for (const key of DATABASE_DETAIL_KEYS) {
        const value = error[key];
        if (typeof value === "string" && value.length > 0) {
            database[key] = value;
        }
    }

    const hasStructuralDetails =
        !!database.constraint ||
        !!database.table ||
        !!database.column ||
        !!database.schema;

    return hasStructuralDetails ? database : undefined;
};

export const mapDatabaseError = (error: unknown): unknown => {
    if (error instanceof DatabaseError) {
        return error;
    }

    const database = getDatabaseErrorDetails(error);
    if (!database) {
        return error;
    }

    if (isForeignKeyViolation(error)) {
        return new ForeignKeyViolationError(database, error);
    }

    if (isUniqueViolation(error)) {
        return new UniqueViolationError(database, error);
    }

    return new DatabaseError("Database operation failed", database, {
        cause: error,
    });
};
