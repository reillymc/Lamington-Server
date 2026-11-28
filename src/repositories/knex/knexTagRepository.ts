import { EnsureArray } from "@reillymc/es-utils";
import type { TagRepository } from "../tagRepository.ts";
import { createKnexRepository } from "./common/createKnexRepository.ts";
import { toUndefined } from "./common/dataFormatting/toUndefined.ts";
import type { KnexDatabase } from "./knex.ts";
import { lamington, TagTable } from "./spec/index.ts";

export const KnexTagRepository = createKnexRepository<
    TagRepository<KnexDatabase>
>({
    readAll: async (db) => {
        const result = await db(lamington.tag).select(
            TagTable.tagId,
            TagTable.parentId,
            TagTable.name,
            TagTable.description,
        );

        return result.map((tag) => ({
            tagId: tag.tagId,
            parentId: toUndefined(tag.parentId),
            name: tag.name,
            description: toUndefined(tag.description),
        }));
    },
    create: async (db, params) =>
        db(lamington.tag)
            .insert(
                EnsureArray(params).map(({ name, description, parentId }) => ({
                    name,
                    description,
                    parentId,
                })),
            )
            .returning([
                TagTable.tagId,
                TagTable.parentId,
                TagTable.name,
                TagTable.description,
            ]),
    verifyExists: async (db, { tags }) => {
        const requestedIds = tags.map(({ tagId }) => tagId);

        if (requestedIds.length === 0) return { tags: [] };

        const rows = await db(lamington.tag)
            .select(TagTable.tagId)
            .whereIn(TagTable.tagId, requestedIds);

        const existing = new Set(rows.map(({ tagId }) => tagId));

        return {
            tags: requestedIds.map((tagId) => ({
                tagId,
                exists: existing.has(tagId),
            })),
        };
    },
});
