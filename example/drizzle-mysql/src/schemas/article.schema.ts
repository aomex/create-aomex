import { drizzleInput, drizzleOutput } from '@aomex/drizzle';
import { articleModel } from '@/models/article.model';

const input = drizzleInput(articleModel)
  .extend('title', (v) => v.trim().length({ min: 5, max: 50 }))
  .extend('summary', (v) => v.trim().length({ max: 200 }));
const output = drizzleOutput(articleModel);

export const articleResponse = output;

export const articleCreateBody = input.pick('title', 'content', 'summary', 'published', 'tags');

export const articleUpdateBody = articleCreateBody.partial();
