import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { randomUUID } from "crypto";
import { getServiceRoleSupabaseClient } from "../utils/supabase";
import { authMiddleware } from "./middleware/auth";
import UserRouter from "./routes/userRoutes";
import RoomRouter from "./routes/roomRoutes";
import CalendarRouter from "./routes/calendarRoutes";
import LibraryRouter from "./routes/libraryRoutes";
import EntriesRouter from "./routes/entriesRoutes";
import YouTubeRouter from "./routes/youtubeRoutes";
import SpotifyRouter from "./routes/spotifyRoutes";
import PlaybackCommandRouter from "./routes/playbackCommandRoutes";
import ChatRouter from "./routes/chatRoutes";
import NotesRouter from "./routes/notesRoutes";
import PostsRouter from "./routes/postsRoutes";
import PushNotificationsRouter from "./routes/pushNotificationsRoutes";
import MonthlyGoalsRouter from "./routes/monthlyGoalsRoutes";
import CloudinaryMediaRouter from "./routes/cloudinaryMediaRoutes";
import FinanceRouter from "./routes/financeRoutes";
import MediaDownloadRouter from "./routes/mediaDownloadRoutes";
import { v2 as cloudinary } from "cloudinary";
import http from "http";
import { Server } from "socket.io";
import socketHandler from "./socket";
import { safeErrorMetadata } from "./utils/safeLog";
import {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketMessageData,
} from "./types/socket";

dotenv.config();

const app = express();
const httpServer = http.createServer(app); //Lets backend serve HTTP routes + WebSocket (real-time) on the same server.
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;
const LOCAL_URL = process.env.LOCAL_URL;
const PUBLIC_URL = process.env.PUBLIC_URL;
const allowedOrigins = Array.from(
  new Set(
    [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      process.env.WEB_ORIGIN,
      LOCAL_URL,
      PUBLIC_URL,
    ].filter((origin): origin is string => Boolean(origin))
  )
);
const corsOptions = {
  origin: allowedOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};
const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketMessageData
>(httpServer, {
  cors: {
    ...corsOptions,
  },
  transports: ["websocket", "polling"], // Allow both WebSocket and polling for ngrok compatibility
  allowEIO3: true, // Allow Engine.IO v3 clients
  pingTimeout: 60000, // Increase ping timeout for ngrok
  pingInterval: 25000, // Increase ping interval for ngrok
});

app.use(cors(corsOptions));
app.use(express.json({ limit: "20mb" })); // For JSON payloads
app.use(express.urlencoded({ limit: "20mb", extended: true }));

app.get("/project-access", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ access: "reserved", buildId: process.env.RENDER_GIT_COMMIT ?? null });
});

// Route mounting (OAuth routes don't need authentication)
app.use("/spotify", SpotifyRouter);

// Apply auth middleware to protected routes
app.use("/users", authMiddleware, UserRouter);
app.use("/rooms", authMiddleware, RoomRouter);
app.use("/calendar", authMiddleware, CalendarRouter);
app.use("/library", authMiddleware, LibraryRouter);
app.use("/entries", authMiddleware, EntriesRouter);
app.use("/posts", authMiddleware, PostsRouter);
app.use("/notes", authMiddleware, NotesRouter);
app.use("/notifications", authMiddleware, PushNotificationsRouter);
app.use("/monthly-goals", authMiddleware, MonthlyGoalsRouter);
app.use("/cloudinary-assets", authMiddleware, CloudinaryMediaRouter);
app.use("/finance", authMiddleware, FinanceRouter);
app.use("/media-download", MediaDownloadRouter);
app.use("/youtube", authMiddleware, YouTubeRouter);
app.use("/rooms", authMiddleware, PlaybackCommandRouter);
app.use("/chat", authMiddleware, ChatRouter);
app.get("/cloudinary-sign", authMiddleware, (_req, res) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { timestamp },
    process.env.CLOUDINARY_API_SECRET!
  );
  res.json({ signature, timestamp });
});

// Global error handler
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const errorId = randomUUID();
  const isDevelopment = process.env.NODE_ENV === "development";

  console.error("unhandled_request_error", {
    errorId,
    ...safeErrorMetadata(err),
  });

  const response: Record<string, unknown> = {
    error: "Ocorreu um erro ao processar a solicitação.",
    errorId,
  };

  if (isDevelopment && err instanceof Error) {
    response.message = err.message;
    response.stack = err.stack;
  }

  res.setHeader("X-Request-Id", errorId);
  res.status(500).json(response);
});

const startServer = async () => {
  try {
    console.log("🔍 Checking Supabase connectivity...");
    const healthCheckSupabase = getServiceRoleSupabaseClient();

    // 1) Quick "head"‐only check on your users table
    let { error } = await healthCheckSupabase
      .from("users")
      .select("user_id", { head: true })
      .limit(1);

    if (error) {
      console.error("server_users_healthcheck_failed", safeErrorMetadata(error));
      return;
    }
    console.log("✅ users table reachable");

    // 2) Verify the exact columns you expect
    const expectedCols = [
      "user_id",
      "email",
      "username",
      "birthdate",
      "photo_url",
      "created_at",
    ].join(",");

    const { error: schemaErr } = await healthCheckSupabase
      .from("users")
      .select(expectedCols, { head: true })
      .limit(1);

    if (schemaErr) {
      console.error("server_users_schema_check_failed", safeErrorMetadata(schemaErr));
      return;
    }
    console.log("✅ users schema and columns OK");

    // 3) All good—start listening
    if (!PORT) {
      throw new Error("🚨 PORT is not defined or invalid.");
    }
    httpServer.listen(PORT, "0.0.0.0", () => {
      console.log("✅ Server listening on port", PORT);
      console.log("✅ Local endpoint:", LOCAL_URL);
      console.log("✅ Public endpoint:", PUBLIC_URL);
      console.log("✅ Socket.IO server initialized");
      console.log("✅ Ngrok-compatible WebSocket configuration active");
    });
  } catch (err: any) {
    console.error("server_start_failed", safeErrorMetadata(err));
    process.exit(1);
  }
};
startServer();
socketHandler(io);
