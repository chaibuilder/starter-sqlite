import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { chaiBuilderPlugin, chaiBuilderSchemaHookSqlite } from 'chaipro/payload'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'
import { Blog } from './collections/Blog'
import { BlogCategories } from './collections/BlogCategories'
import { FormSubmissions } from './collections/FormSubmissions'
import { Media } from './collections/Media'
import { SiteConfig } from './collections/SiteConfig'
import { Users } from './collections/Users'

import { getAdminRoute } from '@/utilities/adminRoute'
import { getMediaStoragePrefix } from '@/utilities/getAppStoragePrefix'
import { mcpOAuthSchemaHookSqlite } from '@/lib/mcp-oauth/schema'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/**
 * Placeholder fallbacks used when env vars are unset (e.g. during CI builds
 * or type generation without a live `.env`).
 */
const PLACEHOLDER_DATABASE_URL = 'file:/tmp/chai-placeholder.db'
const PLACEHOLDER_SECRET = 'chai-unconfigured-placeholder-secret'

const databaseUrl = process.env.DATABASE_URL || PLACEHOLDER_DATABASE_URL
const databaseAuthToken = process.env.DATABASE_AUTH_TOKEN || undefined
const secret = process.env.PAYLOAD_SECRET || PLACEHOLDER_SECRET
const mediaStoragePrefix = getMediaStoragePrefix()

export default buildConfig({
    routes: {
      admin: getAdminRoute(),
    },
    localization: {
      defaultLocale: 'en',
      locales: ['en'],
      fallback: true,
    },
    admin: {
      user: Users.slug,
      importMap: {
        baseDir: path.resolve(dirname),
      },
      meta: {
        titleSuffix: '| ChaiBuilder',
        description: 'ChaiBuilder CMS',
        icons: [
          {
            rel: 'icon',
            type: 'image/svg+xml',
            url: '/favicon.svg',
          },
        ],
        openGraph: {
          title: 'ChaiBuilder',
          siteName: 'ChaiBuilder',
          images: [
            {
              url: '/favicon.svg',
              width: 48,
              height: 48,
            },
          ],
        },
      },
      components: {
        providers: ['chaipro/payload/client#IframeBridge'],
        graphics: {
          Logo: '@/components/admin/Logo#Logo',
          Icon: '@/components/admin/Icon#Icon',
        },
        views: {
          login: {
            Component: '@/components/CustomLoginView#CustomLoginView',
          },
        },
      },
      theme: 'dark',
    },
    collections: [Users, Blog, BlogCategories, Media, SiteConfig, FormSubmissions],
    globals: [],
    editor: lexicalEditor(),
    secret,
    typescript: {
      outputFile: path.resolve(dirname, 'payload-types.ts'),
    },
    db: sqliteAdapter({
      client: {
        url: databaseUrl,
        authToken: databaseAuthToken,
      },
      push: process.env.PAYLOAD_DB_PUSH === 'true',
      beforeSchemaInit: [chaiBuilderSchemaHookSqlite, mcpOAuthSchemaHookSqlite],
      idType: 'uuid',
      transactionOptions: {},
      migrationDir: path.resolve(dirname, 'migrations'),
      // Deliberately no `prodMigrations`: it migrates on every production
      // `payload.init`, including during `next build`. Against a database whose
      // schema came from Drizzle push, that hits an interactive "data loss will
      // occur" prompt which has nothing to answer it, and the build hangs.
      // Apply migrations explicitly with `pnpm payload migrate`.
    }),
    sharp,
    plugins: [
      seoPlugin({
        collections: ['blog', 'site-config'],
        uploadsCollection: 'media',
        generateTitle: ({ doc }) => doc?.title || doc?.name || '',
        generateDescription: ({ doc }) => doc?.excerpt || doc?.tagline || doc?.title || '',
        tabbedUI: true,
      }),
      chaiBuilderPlugin({
        revalidateCollections: ['blog'],
        appCollections: [
          'blog',
          'blog-categories',
          'media',
          'site-config',
          'form-submissions',
        ],
      }),
      // Local disk uploads do not survive a redeploy on serverless hosts, so S3
      // is registered whenever the bucket credentials are present. The app key
      // is required too, since the storage prefix is derived from it — an empty
      // prefix means one of the two is missing.
      ...(mediaStoragePrefix
        ? [
            s3Storage({
              collections: {
                media: { prefix: mediaStoragePrefix },
              },
              bucket: process.env.BUCKET_NAME!,
              config: {
                forcePathStyle: true,
                credentials: {
                  accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
                  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
                },
                region: process.env.S3_REGION || 'auto',
                endpoint: process.env.S3_ENDPOINT || undefined,
              },
            }),
          ]
        : []),
    ],
  })
