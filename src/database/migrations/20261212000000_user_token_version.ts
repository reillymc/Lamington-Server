import type { Knex } from "knex";

export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable("user", (table) => {
        table.integer("tokenVersion").notNullable().defaultTo(0);
    });

    await knex("user").update({ tokenVersion: 1 });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable("user", (table) => {
        table.dropColumn("tokenVersion");
    });
};
