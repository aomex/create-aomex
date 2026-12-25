import { Service } from '@aomex/common';
import { desc, eq } from 'drizzle-orm';
import { articleModel } from '@/models/article.model';
import { db } from '@/services/drizzle.service';
import { remember } from './cache.service';

export default class ArticleService extends Service {
  async findArticles() {
    return await db.select().from(articleModel).orderBy(desc(articleModel.id));
  }

  @remember(2_000)
  async findArticleById(id: number) {
    const [row] = await db.select().from(articleModel).where(eq(articleModel.id, id)).limit(1);
    return row ?? null;
  }

  async createArticle(data: typeof articleModel.$inferInsert) {
    const [created] = await db.insert(articleModel).values(data).$returningId();
    const row = await this.findArticleById(created!.id);
    if (!row) throw new Error('创建文章失败');
    return row;
  }

  async updateArticle(id: number, data: Partial<typeof articleModel.$inferInsert>) {
    await db.update(articleModel).set(data).where(eq(articleModel.id, id));
    return await this.findArticleById(id);
  }

  async deleteArticle(id: number) {
    const row = await this.findArticleById(id);
    if (!row) return null;
    await db.delete(articleModel).where(eq(articleModel.id, id));
    return row;
  }
}
