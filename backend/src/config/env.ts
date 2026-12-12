import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";

// Load backend/.env reliably whether started from backend/ or workspace root
const candidatePaths = [
  path.resolve(process.cwd(), ".env"),
  path.resolve(__dirname, "../../.env"),
  path.resolve(process.cwd(), "backend/.env"),
];

for (const envPath of candidatePaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

export interface AppEnv {
  port: number;
  frontendUrl: string;
  falKey: string;
  isFalConfigured: boolean;
  cloudflareApiToken: string;
  cloudflareAccountId: string;
  isCloudflareConfigured: boolean;
  cloudflareVideoApiToken: string;
  cloudflareVideoModel: string;
  isCloudflareVideoConfigured: boolean;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  isSupabaseConfigured: boolean;
}

function readEnv(key: string): string {
  return (process.env[key] ?? "").trim();
}

const falKey = readEnv("FAL_KEY");
const cloudflareApiToken = readEnv("CLOUDFLARE_API_TOKEN");
const cloudflareAccountId = readEnv("CLOUDFLARE_ACCOUNT_ID");
const cloudflareVideoApiToken =
  readEnv("CLOUDFLARE_VIDEO_API_TOKEN") || cloudflareApiToken;
const cloudflareVideoModel =
  readEnv("CLOUDFLARE_VIDEO_MODEL") || "bytedance/seedance-2.0-mini";
const supabaseUrl = readEnv("SUPABASE_URL");
const supabaseServiceRoleKey = readEnv("SUPABASE_SERVICE_ROLE_KEY");

export const env: AppEnv = {
  port: Number.parseInt(readEnv("PORT") || "3001", 10) || 3001,
  frontendUrl: readEnv("FRONTEND_URL") || "http://localhost:5173",
  falKey,
  isFalConfigured: falKey.length > 0 && falKey !== "YOUR_FAL_KEY",
  cloudflareApiToken,
  cloudflareAccountId,
  isCloudflareConfigured:
    cloudflareApiToken.length > 0 && cloudflareAccountId.length > 0,
  cloudflareVideoApiToken,
  cloudflareVideoModel,
  isCloudflareVideoConfigured:
    cloudflareVideoApiToken.length > 0 && cloudflareAccountId.length > 0,
  supabaseUrl,
  supabaseServiceRoleKey,
  isSupabaseConfigured:
    supabaseUrl.length > 0 &&
    supabaseServiceRoleKey.length > 0 &&
    !supabaseUrl.includes("your-project"),
};
