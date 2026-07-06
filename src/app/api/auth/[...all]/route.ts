import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

// Handles every BetterAuth endpoint: sign-in, callback, get-session, sign-out.
export const { GET, POST } = toNextJsHandler(auth);
