import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`users\` ADD \`reset_password_requested_at\` text;`)
  await db.run(sql`CREATE INDEX \`blog_locales_parent_id_idx\` ON \`blog_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_blog_v_locales_parent_id_idx\` ON \`_blog_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`blog_categories_locales_parent_id_idx\` ON \`blog_categories_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_blog_categories_v_locales_parent_id_idx\` ON \`_blog_categories_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`media_locales_parent_id_idx\` ON \`media_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`site_config_locales_parent_id_idx\` ON \`site_config_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_config_v_locales_parent_id_idx\` ON \`_site_config_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`menus_items_children_locales_parent_id_idx\` ON \`menus_items_children_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`menus_items_locales_parent_id_idx\` ON \`menus_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_menus_v_version_items_children_locales_parent_id_idx\` ON \`_menus_v_version_items_children_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_menus_v_version_items_locales_parent_id_idx\` ON \`_menus_v_version_items_locales\` (\`_parent_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`blog_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`_blog_v_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`blog_categories_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`_blog_categories_v_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`media_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`site_config_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`_site_config_v_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`menus_items_children_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`menus_items_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`_menus_v_version_items_children_locales_parent_id_idx\`;`)
  await db.run(sql`DROP INDEX \`_menus_v_version_items_locales_parent_id_idx\`;`)
  await db.run(sql`ALTER TABLE \`users\` DROP COLUMN \`reset_password_requested_at\`;`)
}
