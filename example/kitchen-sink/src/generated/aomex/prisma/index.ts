// @ts-nocheck
/**
 * 由 aomex-prisma 自动生成，请勿修改。
 *
 * ```ts
 * import { prismaInput, prismaOutput, prismaEnum } from '../generated/aomex/prisma';
 * ```
 *
 * 如需覆盖模型 schema，请在业务侧自行派生后再使用。
 */
import { rule, schema, type ValidatorSchema } from '@aomex/common';

export const prismaEnum = {};

function articleInputSchema() {
  const articleInputColumns = {
    /**
     * Prisma类型：`Int`
     *
     * 数据库默认值：`autoincrement()`
     */
    id: rule.int().optional(),

    /**
     * Prisma类型：`String`
     *
     * 数据库默认值：
     */
    title: rule.string(),

    /**
     * Prisma类型：`String`
     *
     * 数据库默认值：
     */
    content: rule.string(),

    /**
     * Prisma类型：`String?`
     *
     * 数据库默认值：
     */
    summary: rule.string().optional().nullable(),

    /**
     * Prisma类型：`Boolean`
     *
     * 数据库默认值：`false`
     */
    published: rule.boolean().optional(),

    /**
     * Prisma类型：`Json?`
     *
     * 数据库默认值：
     *
     * [ArticleTags]
     */
    tags: rule
      .anyOf([rule.object(), rule.array()])
      .optional()
      .nullable()
      .docs({ description: '[ArticleTags]' }),

    /**
     * Prisma类型：`DateTime`
     *
     * 数据库默认值：`now()`
     */
    created_at: rule.date().optional(),

    /**
     * Prisma类型：`DateTime`
     *
     * 数据库默认值：`now()`
     */
    updated_at: rule.date().optional(),
  };
  return schema(articleInputColumns).asName('articleInput') as ValidatorSchema<
    typeof articleInputColumns
  >;
}

let articleInputSchemaCache: ReturnType<typeof articleInputSchema> | undefined;

function articleOutputSchema() {
  const articleOutputColumns = {
    /**
     * Prisma类型：`Int`
     *
     * 数据库默认值：`autoincrement()`
     */
    id: rule.int(),

    /**
     * Prisma类型：`String`
     *
     * 数据库默认值：
     */
    title: rule.string(),

    /**
     * Prisma类型：`String`
     *
     * 数据库默认值：
     */
    content: rule.string(),

    /**
     * Prisma类型：`String?`
     *
     * 数据库默认值：
     */
    summary: rule.string().nullable(),

    /**
     * Prisma类型：`Boolean`
     *
     * 数据库默认值：`false`
     */
    published: rule.boolean(),

    /**
     * Prisma类型：`Json?`
     *
     * 数据库默认值：
     *
     * [ArticleTags]
     */
    tags: rule
      .anyOf([rule.object(), rule.array()])
      .nullable()
      .docs({ description: '[ArticleTags]' }),

    /**
     * Prisma类型：`DateTime`
     *
     * 数据库默认值：`now()`
     */
    created_at: rule.date(),

    /**
     * Prisma类型：`DateTime`
     *
     * 数据库默认值：`now()`
     */
    updated_at: rule.date(),
  };
  return schema(articleOutputColumns).asName(
    'articleOutput',
  ) as ValidatorSchema<typeof articleOutputColumns>;
}

let articleOutputSchemaCache:
  ReturnType<typeof articleOutputSchema> | undefined;

export const prismaInput = {
  get article() {
    return (articleInputSchemaCache ||= articleInputSchema());
  },
};

export const prismaOutput = {
  get article() {
    return (articleOutputSchemaCache ||= articleOutputSchema());
  },
};
