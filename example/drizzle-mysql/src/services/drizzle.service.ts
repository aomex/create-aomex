import { registerLifecycle } from '@aomex/common';
import { withDrizzleTransactionContext } from '@aomex/drizzle';
import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { configs } from '@/configs';

const pool = mysql.createPool(configs.database);
const client = drizzle({ client: pool });

// 添加事务上下文，transaction() 回调内继续用 db，不必传 tx
export const db = withDrizzleTransactionContext(client);

/**
 * 管理 Drizzle 连接生命周期；业务代码仍可 `import { db } from '@/services/drizzle.service'`。
 */
await registerLifecycle({
  onInit: async () => {
    await pool.query('SELECT 1');
  },
  onDestroy: () => pool.end(),
});
