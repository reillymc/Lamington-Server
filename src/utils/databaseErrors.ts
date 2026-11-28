export type DatabaseErrorDetails = {
    code?: string;
    constraint?: string;
    table?: string;
    column?: string;
    schema?: string;
};

export class DatabaseError extends Error {
    readonly database?: DatabaseErrorDetails;

    constructor(
        message: string,
        database?: DatabaseErrorDetails,
        options?: ErrorOptions,
    ) {
        super(message, options);
        this.name = "DatabaseError";
        this.database = database;
    }
}

export class ForeignKeyViolationError extends DatabaseError {
    constructor(database?: DatabaseErrorDetails, cause?: unknown) {
        super("Foreign key violation", database, { cause });
        this.name = "ForeignKeyViolationError";
    }
}

export class UniqueViolationError extends DatabaseError {
    constructor(database?: DatabaseErrorDetails, cause?: unknown) {
        super("Unique constraint violation", database, { cause });
        this.name = "UniqueViolationError";
    }
}
