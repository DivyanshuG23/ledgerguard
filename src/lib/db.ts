import mongoose, { type Mongoose } from "mongoose";
import { requireEnvVar } from "@/lib/env";

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
}

declare global {
  var __ledgerguardMongoose: MongooseCache | undefined;
}

const cached: MongooseCache = global.__ledgerguardMongoose ?? {
  conn: null,
  promise: null,
};

if (!global.__ledgerguardMongoose) {
  global.__ledgerguardMongoose = cached;
}

/**
 * Establishes and caches a MongoDB connection across Next.js hot reloads and serverless invocations.
 */
export async function connectToDatabase(): Promise<Mongoose> {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = requireEnvVar("MONGODB_URI");
    cached.promise = mongoose.connect(uri, {
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}
