import { config } from "dotenv";

// Keep the pooled and direct URLs together when switching databases.
if (!process.env.DATABASE_URL) {
  config({ path: [".env.local", ".env"], quiet: true });
}
