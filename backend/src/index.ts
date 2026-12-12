import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { agentRouter } from "./routes/agent.routes.js";

const app = express();

app.disable("x-powered-by");

app.use(
  cors({
    origin: env.frontendUrl,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

app.use("/api", agentRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "API route not found.", code: "NOT_FOUND" });
});

app.use(errorMiddleware);

app.listen(env.port, () => {
  console.log(
    `Creativa AI backend listening on http://localhost:${env.port} ` +
      `(falConfigured=${env.isFalConfigured}, supabaseConfigured=${env.isSupabaseConfigured})`
  );
});
