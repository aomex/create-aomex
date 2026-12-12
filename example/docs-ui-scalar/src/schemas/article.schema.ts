import { prismaInput, prismaOutput } from '@/generated/aomex/prisma';
import { rule, Validator } from '@aomex/common';

const tags = rule.array(rule.string());
const input = prismaInput.article
  .extend('tags', () => tags.nullable())
  .extend('title', (v) => v.trim().length({ min: 5, max: 50 }))
  .extend('summary', (v) => v.trim().length({ max: 200 }));
const output = prismaOutput.article.extend('tags', () => tags.nullable());

export const articleResponse = output;

export const articleCreateBody = input.pick('title', 'content', 'summary', 'published', 'tags');

export const articleUpdateBody = articleCreateBody.partial();

declare global {
  namespace PrismaJson {
    type ArticleTags = Validator.Infer<typeof tags>;
  }
}
