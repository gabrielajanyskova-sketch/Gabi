import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
export const plans = sqliteTable("plans", {
  userId: text("user_id").primaryKey(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  updatedAt: text("updated_at").notNull(),
});
